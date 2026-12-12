import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { after, before, it } from "node:test";
import mongoose from "mongoose";
import { pino } from "pino";
import { createApp } from "../src/app.ts";
import { PushJobModel, PushTokenModel } from "../src/models/push.model.ts";
import { SessionModel } from "../src/models/session.model.ts";
import { UserModel } from "../src/models/user.model.ts";
import { processOne } from "../src/services/push.service.ts";

const logger = pino({ level: "silent" });
let server;
let origin;

before(async () => {
  await mongoose.connect(process.env.TEST_MONGO_URI ?? "mongodb://127.0.0.1:27017", {
    dbName: `hermes_push_test_${randomBytes(8).toString("hex")}`,
    serverSelectionTimeoutMS: 5_000,
  });
  await Promise.all([PushJobModel.init(), PushTokenModel.init()]);
  server = createServer(createApp(logger, { verifyGoogle: async () => undefined }));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  origin = `http://127.0.0.1:${server.address().port}/api`;
});

after(async () => {
  if (server?.listening) await new Promise((resolve) => server.close(resolve));
  if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

async function createSession(userId) {
  const token = randomBytes(32).toString("base64url");
  await SessionModel.create({
    userId,
    tokenHash: createHash("sha256").update(token).digest("hex"),
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + 3_600_000),
  });
  return token;
}

async function account(displayName) {
  const user = await UserModel.create({ displayName });
  return { user, session: await createSession(user._id) };
}

async function request(path, { session, method = "GET", body, status = 200 } = {}) {
  const response = await fetch(origin + path, {
    method,
    headers: {
      ...(session && { Authorization: `Bearer ${session}` }),
      ...(body && { "Content-Type": "application/json" }),
    },
    body: body && JSON.stringify(body),
  });
  const result = await response.text();
  assert.equal(response.status, status, `${method} ${path}: ${result}`);
  return result ? JSON.parse(result) : undefined;
}

function register(token, session, status = 204) {
  return request("/push/token", { session, method: "PUT", body: { token }, status });
}

it("sends review and approval pushes to eligible devices and processes Expo receipts", async (t) => {
  const owner = await account("Owner");
  const member = await account("Member");
  const outsider = await account("Outsider");
  const otherOwnerSession = await createSession(owner.user._id);
  const ownerToken = "ExpoPushToken[owner]";
  const revokedToken = "ExpoPushToken[revoked]";
  const memberToken = "ExpoPushToken[member]";
  await register(ownerToken, undefined, 401);
  await register("invalid", owner.session, 400);
  await register(ownerToken, owner.session);
  await register(revokedToken, otherOwnerSession);
  await register(memberToken, member.session);
  await register("ExpoPushToken[outsider]", outsider.session);

  const group = await request("/groups", {
    session: owner.session,
    method: "POST",
    body: { name: "Study group" },
    status: 201,
  });
  const path = `/groups/${group.id}`;
  const invite = await request(path + "/invite", { session: owner.session, method: "POST", status: 201 });
  await request("/groups/join", { session: member.session, method: "POST", body: { token: invite.token } });

  const task = await request(path + "/tasks", {
    session: owner.session,
    method: "POST",
    status: 201,
    body: {
      title: "Walk",
      description: "Go for a walk",
      minSteps: 10,
      minMemberApprovals: 1,
      rewardMinutes: 5,
      pendingAppPolicy: { effect: "log", appIds: ["com.example.video"] },
    },
  });
  const log = (eventId, appId) =>
    request(path + "/usage", {
      session: member.session,
      method: "POST",
      body: { eventId, appId, startedAt: new Date(Date.now() + 1_000).toISOString(), durationSeconds: 30 },
    });
  await log("non-violation", "com.example.other");
  assert.deepEqual((await log("violation", "com.example.video")).pendingTaskLogIds, [task._id]);
  await log("violation", "com.example.video");
  await log("second-violation", "com.example.video");

  const submission = await request(`${path}/tasks/${task._id}/submissions`, {
    session: member.session,
    method: "POST",
    body: { proof: { type: "step_count", stepCount: 10 } },
  });
  assert.equal(submission.status, "pending");
  assert.equal(await PushJobModel.countDocuments({ type: "task_approved" }), 0);
  assert.equal(await PushJobModel.countDocuments({ type: "proof_review" }), 2);
  assert.equal(await PushJobModel.countDocuments({ type: "group_usage" }), 0);
  assert.equal(
    (await request(`${path}/submissions/${submission._id}`, { session: owner.session }))._id,
    submission._id,
  );
  await request(`${path}/submissions/${submission._id}`, { session: outsider.session, status: 403 });
  await request("/auth/logout", { session: otherOwnerSession, method: "POST", status: 204 });

  const sent = [];
  const actualFetch = globalThis.fetch;
  let throttle = true;
  let receiptThrottle = true;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (typeof url !== "string" || !url.startsWith("https://exp.host/--/api/v2/push/")) return actualFetch(url, init);
    const body = JSON.parse(init.body);
    if (url.endsWith("/send")) {
      if (throttle) {
        throttle = false;
        return Response.json({}, { status: 429 });
      }
      sent.push(body);
      return Response.json({ data: { status: "ok", id: `ticket-${sent.length}` } });
    }
    return Response.json({
      data: Object.fromEntries(
        body.ids.map((id) => {
          if (id === "ticket-2" && receiptThrottle) {
            receiptThrottle = false;
            return [id, { status: "error", details: { error: "MessageRateExceeded" } }];
          }
          if (id === "ticket-3") return [id, { status: "error", details: { error: "DeviceNotRegistered" } }];
          return [id, { status: "ok" }];
        }),
      ),
    });
  });
  while (await processOne()) {
    // Drain ready jobs.
  }
  const delayed = await PushJobModel.findOne({ state: "pending" }).lean();
  assert.ok(delayed?.nextAt > new Date());
  await PushJobModel.updateOne({ _id: delayed._id }, { $set: { nextAt: new Date(0) } });
  while (await processOne()) {
    // Drain ready jobs.
  }
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, ownerToken);
  assert.equal(sent[0].title, "Proof ready for review");
  assert.deepEqual(sent[0].data, { type: "proof_review", groupId: group.id, submissionId: submission._id });
  const approve = () =>
    request(`${path}/submissions/${submission._id}/approvals`, {
      session: owner.session,
      method: "POST",
      body: { attempt: submission.attempt },
    });
  assert.equal((await approve()).status, "approved");
  await approve();
  assert.equal(await PushJobModel.countDocuments({ type: "task_approved" }), 1);
  while (await processOne()) {
    // Drain ready jobs.
  }
  assert.equal(sent.length, 2);
  assert.equal(sent[1].to, memberToken);
  assert.equal(sent[1].title, "Screen time earned");
  assert.equal(sent[1].body, "Your task was approved. You earned 5 minutes of screen time.");
  await PushJobModel.updateMany({ state: "receipt" }, { $set: { nextAt: new Date(0) } });
  while (await processOne()) {
    // Drain ready jobs.
  }
  const receiptRetry = await PushJobModel.findOne({ state: "pending", type: "task_approved" }).lean();
  assert.ok(receiptRetry && receiptRetry.nextAt > new Date());
  assert.equal(receiptRetry.ticketId, undefined);
  await PushJobModel.updateOne({ _id: receiptRetry._id }, { $set: { nextAt: new Date(0) } });
  while (await processOne()) {
    // Drain ready jobs.
  }
  assert.equal(sent.length, 3);
  await PushJobModel.updateMany({ state: "receipt" }, { $set: { nextAt: new Date(0) } });
  while (await processOne()) {
    // Drain ready jobs.
  }
  assert.equal(await PushTokenModel.exists({ token: memberToken }), null);
  assert.equal(await PushJobModel.countDocuments({ state: { $ne: "done" } }), 0);
});
it("suppresses superseded verdicts and rearms depletion after a reward", async (t) => {
  const owner = await account("Balance owner");
  await register("ExpoPushToken[balance]", owner.session);
  const group = await request("/groups", {
    session: owner.session,
    method: "POST",
    body: { name: "Balance" },
    status: 201,
  });
  const path = `/groups/${group.id}`;
  await request(path + "/balance-policy", {
    session: owner.session,
    method: "PUT",
    body: { enabled: true, appIds: ["app.test"], effect: "log", startingBalanceMinutes: 1 },
  });
  await request(path + "/balance", { session: owner.session });
  const usage = (eventId) =>
    request(path + "/usage", {
      session: owner.session,
      method: "POST",
      body: { eventId, appId: "app.test", startedAt: new Date(Date.now() + 1000).toISOString(), durationSeconds: 60 },
    });
  await Promise.all([usage("first"), usage("first")]);
  assert.equal(await PushJobModel.countDocuments({ groupId: group.id, type: "balance_depleted" }), 1);
  assert.equal((await request(path + "/stats", { session: owner.session })).balanceExceededUsage.length, 1);
  const task = await request(path + "/tasks", {
    session: owner.session,
    method: "POST",
    status: 201,
    body: {
      title: "Walk",
      description: "Walk",
      minSteps: 10,
      minMemberApprovals: 0,
      rewardMinutes: 2,
      pendingAppPolicy: { effect: "log", appIds: ["app.test"] },
    },
  });
  const submit = (steps) =>
    request(`${path}/tasks/${task._id}/submissions`, {
      session: owner.session,
      method: "POST",
      body: { proof: { type: "step_count", stepCount: steps } },
    });
  const rejected = await submit(1);
  assert.equal(rejected.status, "rejected");
  assert.equal(await PushJobModel.countDocuments({ groupId: group.id, type: "proof_rejected" }), 1);
  const approved = await submit(10);
  assert.equal(approved.status, "approved");
  const sent = [];
  const actualFetch = globalThis.fetch;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (typeof url !== "string" || !url.startsWith("https://exp.host/--/api/v2/push/")) return actualFetch(url, init);
    const body = JSON.parse(init.body);
    sent.push(body);
    return Response.json({ data: { status: "ok", id: `ticket-${sent.length}` } });
  });
  while (await processOne()) {
    // Drain ready jobs.
  }
  assert.deepEqual(
    sent.map((message) => message.data.type),
    ["task_approved"],
  );
  await Promise.all([usage("second"), usage("third")]);
  assert.equal(await PushJobModel.countDocuments({ groupId: group.id, type: "balance_depleted" }), 2);
  while (await processOne()) {
    // Drain ready jobs.
  }
  assert.equal(sent.at(-1).title, "Screen time used up");
  assert.equal(sent.at(-1).body, "You\u2019re out of screen time. Open Balance to see your usage and earn more time.");
});
it("routes a zero-reward Solo approval and a final rejection", async (t) => {
  const owner = await account("Solo owner");
  await register("ExpoPushToken[solo]", owner.session);
  const solo = await request("/groups/solo", { session: owner.session, method: "PUT" });
  const path = `/groups/${solo.id}`;
  const task = await request(path + "/tasks", {
    session: owner.session,
    method: "POST",
    status: 201,
    body: {
      title: "Steps",
      description: "Walk",
      minSteps: 10,
      minMemberApprovals: 0,
      rewardMinutes: 0,
      pendingAppPolicy: { effect: "log", appIds: ["app.test"] },
    },
  });
  const submit = (steps) =>
    request(`${path}/tasks/${task._id}/submissions`, {
      session: owner.session,
      method: "POST",
      body: { proof: { type: "step_count", stepCount: steps } },
    });
  const sent = [];
  const actualFetch = globalThis.fetch;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (typeof url !== "string" || !url.startsWith("https://exp.host/--/api/v2/push/")) return actualFetch(url, init);
    sent.push(JSON.parse(init.body));
    return Response.json({ data: { status: "ok", id: `ticket-solo-${sent.length}` } });
  });
  const rejected = await submit(1);
  while (await processOne()) {
    // Drain ready jobs.
  }
  assert.equal(sent[0].title, "Proof needs another try");
  assert.deepEqual(sent[0].data, { type: "proof_rejected", groupId: "solo", submissionId: rejected._id });
  await submit(10);
  while (await processOne()) {
    // Drain ready jobs.
  }
  assert.equal(sent[1].title, "Task approved");
  assert.equal(sent[1].body, "Your task was approved.");
  assert.equal(sent[1].data.groupId, "solo");
});
it("skips reviewers who have already voted and delivers to remaining members", async (t) => {
  const owner = await account("Submitter");
  const first = await account("First reviewer");
  const second = await account("Second reviewer");
  await register("ExpoPushToken[first-reviewer]", first.session);
  await register("ExpoPushToken[second-reviewer]", second.session);
  const group = await request("/groups", {
    session: owner.session,
    method: "POST",
    body: { name: "Reviews" },
    status: 201,
  });
  const path = `/groups/${group.id}`;
  for (const member of [first, second]) {
    const invite = await request(path + "/invite", { session: owner.session, method: "POST", status: 201 });
    await request("/groups/join", { session: member.session, method: "POST", body: { token: invite.token } });
  }
  const task = await request(path + "/tasks", {
    session: owner.session,
    method: "POST",
    status: 201,
    body: {
      title: "Walk",
      description: "Walk",
      minSteps: 10,
      minMemberApprovals: 2,
      rewardMinutes: 1,
      pendingAppPolicy: { effect: "log", appIds: ["app.test"] },
    },
  });
  const submission = await request(`${path}/tasks/${task._id}/submissions`, {
    session: owner.session,
    method: "POST",
    body: { proof: { type: "step_count", stepCount: 10 } },
  });
  await request(`${path}/submissions/${submission._id}/approvals`, {
    session: first.session,
    method: "POST",
    body: { attempt: submission.attempt },
  });
  const sent = [];
  const actualFetch = globalThis.fetch;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (typeof url !== "string" || !url.startsWith("https://exp.host/--/api/v2/push/")) return actualFetch(url, init);
    sent.push(JSON.parse(init.body));
    return Response.json({ data: { status: "ok", id: "ticket-review" } });
  });
  while (await processOne()) {
    // Drain ready jobs.
  }
  assert.deepEqual(
    sent.map((message) => message.to),
    ["ExpoPushToken[second-reviewer]"],
  );
});
