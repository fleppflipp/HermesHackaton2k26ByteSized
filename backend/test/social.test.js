import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { after, before, describe, it } from "node:test";
import mongoose from "mongoose";
import { pino } from "pino";
import { createApp } from "../src/app.ts";
import { AppUsageEventModel } from "../src/models/appUsageEvent.model.ts";
import { GroupModel } from "../src/models/group.model.ts";
import { TaskSubmissionModel } from "../src/models/taskSubmission.model.ts";
import { UserModel } from "../src/models/user.model.ts";
import { createProofReviewer } from "../src/services/proofReviewer.service.ts";

const mongoUri = process.env.TEST_MONGO_URI ?? "mongodb://127.0.0.1:27017";
const dbName = `hermes_social_test_${randomBytes(8).toString("hex")}`;
const logger = pino({ level: "silent" });
const steps = (stepCount) => ({ proof: { type: "step_count", stepCount } });
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAen63NgAAAAASUVORK5CYII=",
  "base64",
);

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return `http://127.0.0.1:${server.address().port}`;
}

async function close(server) {
  if (!server?.listening) return;
  server.close();
  await once(server, "close");
}

function client(baseUrl) {
  return async function request(path, { method = "GET", actor, body, contentType, status = 200 } = {}) {
    const response = await fetch(`${baseUrl}/api${path}`, {
      method,
      headers: {
        ...(actor && { "X-User-Id": actor }),
        ...(body !== undefined && { "Content-Type": contentType ?? "application/json" }),
      },
      body: body === undefined || Buffer.isBuffer(body) ? body : JSON.stringify(body),
    });
    const type = response.headers.get("content-type") ?? "";
    const result = type.includes("application/json")
      ? await response.json()
      : Buffer.from(await response.arrayBuffer());
    assert.equal(response.status, status, `${method} ${path}: ${JSON.stringify(result)}`);
    return result;
  };
}

describe("social HTTP API", () => {
  let server;
  let request;

  before(async () => {
    await mongoose.connect(mongoUri, { dbName, serverSelectionTimeoutMS: 5_000 });
    await Promise.all([UserModel.init(), GroupModel.init(), TaskSubmissionModel.init(), AppUsageEventModel.init()]);
    server = createServer(
      createApp(logger, {
        reviewer: async (_task, proof) => {
          if (proof.type !== "step_count") return;
          return proof.stepCount >= 10 ? "approved" : "rejected";
        },
      }),
    );
    request = client(await listen(server));
  });

  after(async () => {
    await close(server);
    if (mongoose.connection.name === dbName && mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
    }
    await mongoose.disconnect();
  });

  function addUser(displayName) {
    return request("/users", { method: "POST", body: { displayName }, status: 201 });
  }

  async function createGroup() {
    const [owner, member, secondMember, outsider] = await Promise.all(
      ["Owner", "Member", "Second member", "Outsider"].map((name) => addUser(name)),
    );
    const group = await request("/groups", {
      actor: owner.id,
      method: "POST",
      body: { name: "Study group" },
      status: 201,
    });
    const path = `/groups/${group.id}`;
    const invite = await request(`${path}/invite`, { actor: owner.id, method: "POST", status: 201 });
    return { owner, member, secondMember, outsider, group, path, token: invite.token };
  }

  function join(actor, token, status = 200) {
    return request("/groups/join", { actor, body: { token }, method: "POST", status });
  }

  it("creates, joins and scopes groups, and stores binary user and group avatars", async () => {
    const { owner, member, outsider, group, path, token } = await createGroup();
    await request("/health");
    await request("/groups", { status: 400 });
    assert.equal((await request(path, { actor: outsider.id, status: 403 })).code, "GROUP_MEMBERSHIP_REQUIRED");
    assert.equal(
      (await request(`${path}/invite`, { actor: outsider.id, method: "POST", status: 403 })).code,
      "GROUP_MEMBERSHIP_REQUIRED",
    );
    const joins = await Promise.all([join(member.id, token), join(member.id, token)]);
    assert(joins.every((joined) => joined.role === "member" && joined.memberCount === 2));
    const forbidden = await request(`${path}/invite`, { actor: member.id, method: "POST", status: 403 });
    assert.equal(forbidden.code, "GROUP_OWNER_REQUIRED");
    await request("/users/me", { actor: member.id, method: "PUT", body: { displayName: "Updated" } });
    await request("/users/me/avatar", {
      actor: member.id,
      method: "PUT",
      body: png,
      contentType: "image/png",
      status: 204,
    });
    await request(`${path}/avatar`, {
      actor: owner.id,
      method: "PUT",
      body: png,
      contentType: "image/png",
      status: 204,
    });
    await request(`${path}/avatar`, { actor: outsider.id, status: 403 });
    assert.deepEqual(await request(`${path}/avatar`, { actor: member.id }), png);
    assert.deepEqual(await request(`/users/${member.id}/avatar`), png);
    await request("/users/me/avatar", {
      actor: member.id,
      method: "PUT",
      body: png,
      contentType: "image/jpeg",
      status: 415,
    });
    await request("/users/me/avatar", {
      actor: member.id,
      method: "PUT",
      body: Buffer.alloc(256 * 1024 + 1),
      contentType: "image/png",
      status: 413,
    });
    const view = await request(path, { actor: member.id });
    assert.equal(view.avatarUrl, `/api${path}/avatar`);
    assert.equal(view.members[1].profile.displayName, "Updated");
    assert.equal(view.members.length, 2);
    assert.equal(view.invite, undefined);
    assert.equal(view.avatar, undefined);
    assert.deepEqual(
      (await request("/groups", { actor: member.id })).map(({ id, avatarUrl }) => ({ id, avatarUrl })),
      [{ id: group.id, avatarUrl: `/api${path}/avatar` }],
    );
    const rotated = await request(`${path}/invite`, { actor: owner.id, method: "POST", status: 201 });
    await join(outsider.id, token, 404);
    await request(`${path}/invite`, { actor: owner.id, method: "DELETE", status: 204 });
    await join(outsider.id, rotated.token, 404);
  });

  it("reviews mandatory proof, retries rejected attempts and awards a group reward once", async () => {
    const { owner, member, secondMember, outsider, path, token } = await createGroup();
    const body = { title: "Walk", description: "Walk at least ten steps", minMemberApprovals: 2, rewardMinutes: 30 };
    const impossible = await request(`${path}/tasks`, { actor: owner.id, method: "POST", body, status: 400 });
    assert.equal(impossible.code, "INVALID_APPROVAL_THRESHOLD");
    await Promise.all([join(member.id, token), join(secondMember.id, token)]);
    const task = await request(`${path}/tasks`, { actor: owner.id, method: "POST", body, status: 201 });
    const submit = `${path}/tasks/${task._id}/submissions`;
    await request(submit, { actor: member.id, method: "POST", body: {}, status: 400 });
    await request(submit, { actor: outsider.id, method: "POST", body: steps(10), status: 403 });
    const rejected = await request(submit, { actor: member.id, method: "POST", body: steps(0) });
    assert.equal(rejected.status, "rejected");
    const submission = await request(submit, { actor: member.id, method: "POST", body: steps(10) });
    assert.equal(submission._id, rejected._id);
    assert.equal(submission.attempt, 2);
    assert.equal(submission.status, "pending");
    assert.equal(submission.aiStatus, "approved");
    const approvals = `${path}/submissions/${submission._id}/approvals`;
    await request(approvals, { actor: owner.id, method: "POST", body: { attempt: 1 }, status: 409 });
    await request(approvals, { actor: member.id, method: "POST", body: { attempt: 2 }, status: 403 });
    const first = await Promise.all(
      [owner.id, owner.id].map((actor) => request(approvals, { actor, method: "POST", body: { attempt: 2 } })),
    );
    assert(first.every((entry) => entry.status === "pending" && entry.approvedByUserIds.length === 1));
    const completed = await request(approvals, { actor: secondMember.id, method: "POST", body: { attempt: 2 } });
    assert.equal(completed.status, "approved");
    assert.equal(completed.approvedByUserIds.length, 2);
    await request(submit, { actor: member.id, method: "POST", body: steps(10) });
    await request(`${path}/submissions`, { actor: outsider.id, status: 403 });
    assert.equal((await request(`${path}/submissions`, { actor: owner.id })).length, 1);
    const stats = await request(`${path}/stats`, { actor: owner.id });
    const statsForMember = stats.members.find(({ userId }) => userId === member.id);
    assert.equal(statsForMember.tasksCompleted, 1);
    assert.equal(statsForMember.earnedMinutes, 30);
  });

  it("keeps a media submission pending when the reviewer cannot return a verdict", async () => {
    const { owner, path } = await createGroup();
    const task = await request(`${path}/tasks`, {
      actor: owner.id,
      method: "POST",
      status: 201,
      body: { title: "Clean up", description: "Record the cleared desk", rewardMinutes: 5 },
    });
    const submission = await request(`${path}/tasks/${task._id}/submissions`, {
      actor: owner.id,
      method: "POST",
      body: { proof: { type: "video", fileId: "proof-for-reviewer" } },
    });
    assert.equal(submission.aiStatus, "pending");
    const retry = await request(`${path}/submissions/${submission._id}/review`, { actor: owner.id, method: "POST" });
    assert.equal(retry.status, "pending");
    assert.equal((await request(`${path}/stats`, { actor: owner.id })).members[0].earnedMinutes, 0);
  });

  it("evaluates rules for the targeted members and records scoped, idempotent usage statistics", async () => {
    const { owner, member, outsider, path, token } = await createGroup();
    await join(member.id, token);
    const position = { latitude: 46.77, longitude: 23.59 };
    const location = {
      name: "Campus",
      type: "location",
      effect: "log",
      appIds: ["tiktok"],
      config: { position, radiusMeters: 80, userIds: [member.id] },
    };
    const campusRule = await request(`${path}/rules`, { actor: owner.id, method: "POST", body: location, status: 201 });
    const blockRule = await request(`${path}/rules`, {
      actor: owner.id,
      method: "POST",
      status: 201,
      body: { ...location, name: "Campus block", effect: "block", appIds: ["games"] },
    });
    await request(`${path}/rules`, {
      actor: owner.id,
      method: "POST",
      status: 400,
      body: { ...location, config: { ...location.config, userIds: [outsider.id] } },
    });
    await request(`${path}/rules`, {
      actor: owner.id,
      method: "POST",
      status: 201,
      body: {
        name: "Together",
        type: "togetherness",
        effect: "block",
        appIds: ["tiktok"],
        config: { radiusMeters: 25, minMembers: 2 },
      },
    });
    const task = await request(`${path}/tasks`, {
      actor: owner.id,
      method: "POST",
      status: 201,
      body: {
        title: "Walk",
        description: "Walk first",
        rewardMinutes: 5,
        pendingAppPolicy: { effect: "log", appIds: ["tiktok"] },
      },
    });
    const evaluate = (actor) => request(`${path}/rules/evaluate`, { actor, method: "POST", body: { position } });
    assert.deepEqual((await evaluate(owner.id)).blockedAppIds, []);
    assert.deepEqual((await evaluate(member.id)).blockedAppIds.sort(), ["games", "tiktok"]);
    assert.deepEqual((await evaluate(owner.id)).blockedAppIds, ["tiktok"]);
    const startedAt = new Date().toISOString();
    const usage = { eventId: "event1", appId: "tiktok", durationSeconds: 30, startedAt, position };
    const log = (actor, body) => request(`${path}/usage`, { actor, method: "POST", body });
    await request(`${path}/usage`, {
      actor: member.id,
      method: "POST",
      body: { ...usage, startedAt: new Date(Date.now() - 3_600_000).toISOString() },
      status: 400,
    });
    const [event, duplicate] = await Promise.all([log(member.id, usage), log(member.id, usage)]);
    assert.equal(event._id, duplicate._id);
    assert.equal(event.policyEvaluated, true);
    assert.deepEqual(event.locationLogRuleIds, [campusRule._id]);
    assert.deepEqual(event.pendingTaskLogIds, [task._id]);
    assert.equal(event.position, undefined);
    assert.deepEqual((await log(owner.id, usage)).locationLogRuleIds, []);
    await request(`${path}/tasks/${task._id}/submissions`, { actor: member.id, method: "POST", body: steps(10) });
    assert(!(await evaluate(member.id)).decisions.some(({ source }) => source === "pending_task"));
    await request(`${path}/rules/${blockRule._id}`, {
      actor: owner.id,
      method: "PUT",
      body: { ...location, name: "Campus block", effect: "block", appIds: ["games"], enabled: false },
    });
    assert.deepEqual((await evaluate(member.id)).blockedAppIds, ["tiktok"]);
    const delayed = await log(member.id, { ...usage, eventId: "delayed-after-policy-edit" });
    assert.equal(delayed.policyEvaluated, false);
    assert.deepEqual(delayed.locationLogRuleIds, []);
    assert.deepEqual(delayed.pendingTaskLogIds, []);
    const stats = await request(`${path}/stats`, { actor: member.id });
    assert.equal(stats.members.find(({ userId }) => userId === member.id).screenTimeSeconds, 60);
    assert.deepEqual(stats.wallOfShame, [
      {
        userId: member.id,
        appId: "tiktok",
        ruleId: campusRule._id,
        ruleName: "Campus",
        durationSeconds: 30,
      },
    ]);
    assert.deepEqual(
      stats.pendingTaskUsage,
      [member.id, owner.id].sort().map((userId) => ({
        userId,
        appId: "tiktok",
        taskId: task._id,
        taskTitle: "Walk",
        durationSeconds: 30,
      })),
    );
    const filtered = await request(`${path}/stats?from=${new Date().toISOString()}`, { actor: member.id });
    assert.deepEqual(filtered.wallOfShame, []);
    await request(`${path}/stats`, { actor: outsider.id, status: 403 });
  });

  it("shares member locations within the group until a member stops sharing", async () => {
    const { owner, member, outsider, path, token } = await createGroup();
    await join(member.id, token);
    const position = { latitude: 46.77, longitude: 23.59 };
    const share = (actor, status = 204) =>
      request(`${path}/locations/me`, { actor, method: "PUT", body: { position }, status });
    await share(owner.id);
    await share(member.id);
    await share(outsider.id, 403);
    const shared = await request(`${path}/locations`, { actor: member.id });
    assert.deepEqual(
      shared.map(({ displayName, position: sharedPosition }) => ({ displayName, position: sharedPosition })),
      [
        { displayName: "Owner", position },
        { displayName: "Member", position },
      ],
    );
    await request(`${path}/locations/me`, { actor: member.id, method: "DELETE", status: 204 });
    const remaining = await request(`${path}/locations`, { actor: owner.id });
    assert.deepEqual(
      remaining.map(({ userId }) => userId),
      [owner.id],
    );
    await request(`${path}/locations`, { actor: outsider.id, status: 403 });
  });
});

it("uses the configured proof reviewer contract and keeps failed reviews pending", async () => {
  let received;
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    received = { authorization: req.headers.authorization, body: JSON.parse(Buffer.concat(chunks).toString()) };
    res.setHeader("Content-Type", "application/json");
    res.end(req.url === "/review" ? JSON.stringify({ status: "approved" }) : JSON.stringify({ status: "unknown" }));
  });
  const url = await listen(server);
  try {
    const task = { title: "Walk", description: "Ten steps", rewardMinutes: 10, minMemberApprovals: 0 };
    const proof = { type: "step_count", stepCount: 10 };
    assert.equal(await createProofReviewer(`${url}/review`, "test-token")(task, proof), "approved");
    assert.deepEqual(received, { authorization: "Bearer test-token", body: { task, proof } });
    assert.equal(await createProofReviewer(`${url}/invalid`)(task, proof), undefined);
    assert.equal(createProofReviewer(), undefined);
  } finally {
    await close(server);
  }
});
