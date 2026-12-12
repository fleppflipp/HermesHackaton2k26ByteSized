import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { after, before, describe, it } from "node:test";
import mongoose from "mongoose";
import { pino } from "pino";
import { createApp } from "../src/app.ts";
import { AppUsageEventModel } from "../src/models/appUsageEvent.model.ts";
import { GroupModel } from "../src/models/group.model.ts";
import { ScreenTimeBalanceModel } from "../src/models/screenTimeBalance.model.ts";
import { ScreenTimeTransactionModel } from "../src/models/screenTimeTransaction.model.ts";
import { TaskSubmissionModel } from "../src/models/taskSubmission.model.ts";
import { SessionModel } from "../src/models/session.model.ts";
import { UserModel } from "../src/models/user.model.ts";

const mongoUri = process.env.TEST_MONGO_URI ?? "mongodb://127.0.0.1:27017";
const dbName = `hermes_balance_test_${randomBytes(8).toString("hex")}`;
const logger = pino({ level: "silent" });
const sessions = new Map();
const steps = (stepCount) => ({ proof: { type: "step_count", stepCount } });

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
  return async function request(path, { method = "GET", actor, body, status = 200 } = {}) {
    const response = await fetch(`${baseUrl}/api${path}`, {
      method,
      headers: {
        ...(actor && { Authorization: `Bearer ${sessions.get(actor)}` }),
        ...(body !== undefined && { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const result = await response.json();
    assert.equal(response.status, status, `${method} ${path}: ${JSON.stringify(result)}`);
    return result;
  };
}

describe("spendable screen time balance API", () => {
  let server;
  let request;

  before(async () => {
    await mongoose.connect(mongoUri, { dbName, serverSelectionTimeoutMS: 5_000 });
    await Promise.all([
      UserModel.init(),
      GroupModel.init(),
      TaskSubmissionModel.init(),
      AppUsageEventModel.init(),
      ScreenTimeBalanceModel.init(),
      ScreenTimeTransactionModel.init(),
    ]);
    server = createServer(
      createApp(logger, {
        verifyGoogle: async () => undefined,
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

  async function addUser(displayName) {
    const user = await UserModel.create({ displayName });
    const sessionToken = randomBytes(32).toString("base64url");
    await SessionModel.create({
      tokenHash: createHash("sha256").update(sessionToken).digest("hex"),
      userId: user._id,
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 86400000),
    });
    sessions.set(user.id, sessionToken);
    return { id: user.id, displayName };
  }

  async function setupGroup() {
    const [owner, member] = await Promise.all([addUser("Owner"), addUser("Member")]);
    const group = await request("/groups", {
      actor: owner.id,
      method: "POST",
      body: { name: "Balance Group" },
      status: 201,
    });
    const path = `/groups/${group.id}`;
    const invite = await request(`${path}/invite`, { actor: owner.id, method: "POST", status: 201 });
    await request("/groups/join", { actor: member.id, method: "POST", body: { token: invite.token } });
    return { owner, member, group, path };
  }

  it("requires ownership to configure balancePolicy", async () => {
    const { owner, member, path } = await setupGroup();
    await request(`${path}/balance-policy`, {
      actor: member.id,
      method: "PUT",
      body: { enabled: true, appIds: ["com.instagram.android"], effect: "block", startingBalanceMinutes: 10 },
      status: 403,
    });
    const policy = await request(`${path}/balance-policy`, {
      actor: owner.id,
      method: "PUT",
      body: { enabled: true, appIds: ["com.instagram.android"], effect: "block", startingBalanceMinutes: 10 },
    });
    assert.equal(policy.enabled, true);
    assert.equal(policy.startingBalanceMinutes, 10);

    const details = await request(path, { actor: member.id });
    assert.equal(details.balancePolicy.startingBalanceMinutes, 10);
  });

  it("tracks starting balance, task rewards, app usage debits, debt, and rule evaluation", async () => {
    const { owner, member, path } = await setupGroup();

    await request(`${path}/balance-policy`, {
      actor: owner.id,
      method: "PUT",
      body: {
        enabled: true,
        appIds: ["com.instagram.android"],
        effect: "block",
        startingBalanceMinutes: 5,
      },
    });

    // Initial balance is 5 minutes = 300s
    const initial = await request(`${path}/balance`, { actor: member.id });
    assert.equal(initial.balanceSeconds, 300);
    assert.equal(initial.earnedSeconds, 300);
    assert.equal(initial.spentSeconds, 0);

    // Positive balance -> not blocked
    const evalOk = await request(`${path}/rules/evaluate`, { actor: member.id, method: "POST", body: {} });
    assert.deepEqual(evalOk.blockedAppIds, []);
    assert.equal(evalOk.balance.balanceSeconds, 300);

    // Non-regulated app usage does not debit balance
    await request(`${path}/usage`, {
      actor: member.id,
      method: "POST",
      body: {
        eventId: "unregulated-1",
        appId: "com.spotify.music",
        startedAt: new Date(Date.now() + 1_000).toISOString(),
        durationSeconds: 120,
      },
    });
    const afterUnregulated = await request(`${path}/balance`, { actor: member.id });
    assert.equal(afterUnregulated.balanceSeconds, 300);

    // Regulated app usage debits balance and goes into debt (300 - 450 = -150)
    await request(`${path}/usage`, {
      actor: member.id,
      method: "POST",
      body: {
        eventId: "insta-1",
        appId: "com.instagram.android",
        startedAt: new Date(Date.now() + 2_000).toISOString(),
        durationSeconds: 450,
      },
    });
    // Duplicate eventId is idempotent
    await request(`${path}/usage`, {
      actor: member.id,
      method: "POST",
      body: {
        eventId: "insta-1",
        appId: "com.instagram.android",
        startedAt: new Date(Date.now() + 2_000).toISOString(),
        durationSeconds: 450,
      },
    });

    const inDebt = await request(`${path}/balance`, { actor: member.id });
    assert.equal(inDebt.balanceSeconds, -150);
    assert.equal(inDebt.spentSeconds, 450);

    // Balance <= 0 with block effect -> blocked
    const evalBlocked = await request(`${path}/rules/evaluate`, { actor: member.id, method: "POST", body: {} });
    assert.deepEqual(evalBlocked.blockedAppIds, ["com.instagram.android"]);
    assert.equal(
      evalBlocked.decisions.some((d) => d.source === "balance" && d.effect === "block"),
      true,
    );

    // Complete a task worth 5 minutes (+300s) -> -150 + 300 = +150s
    const task = await request(`${path}/tasks`, {
      actor: owner.id,
      method: "POST",
      body: { title: "Walk", description: "Walk 10 steps", rewardMinutes: 5, minMemberApprovals: 1, minSteps: 10 },
      status: 201,
    });
    const sub = await request(`${path}/tasks/${task._id}/submissions`, {
      actor: member.id,
      method: "POST",
      body: steps(20),
    });
    assert.equal(sub.status, "pending");

    // Not approved yet -> still in debt
    assert.equal((await request(`${path}/balance`, { actor: member.id })).balanceSeconds, -150);

    // Owner approves -> now approved and credited once
    await request(`${path}/submissions/${sub._id}/approvals`, {
      actor: owner.id,
      method: "POST",
      body: { attempt: 1 },
    });
    // Repeated approval is idempotent
    await request(`${path}/submissions/${sub._id}/approvals`, {
      actor: owner.id,
      method: "POST",
      body: { attempt: 1 },
    });

    const recovered = await request(`${path}/balance`, { actor: member.id });
    assert.equal(recovered.balanceSeconds, 150);
    assert.equal(recovered.earnedSeconds, 600);
    assert.equal(recovered.spentSeconds, 450);

    const evalRecovered = await request(`${path}/rules/evaluate`, { actor: member.id, method: "POST", body: {} });
    assert.deepEqual(evalRecovered.blockedAppIds, []);

    const txs = await request(`${path}/balance/transactions`, { actor: member.id });
    assert.equal(txs.length, 3);
    assert.deepEqual(
      txs.map((t) => t.type),
      ["task_reward", "app_usage", "initial_grant"],
    );

    const stats = await request(`${path}/stats`, { actor: member.id });
    const memberStat = stats.members.find((m) => m.userId === member.id);
    assert.equal(memberStat.balanceSeconds, 150);
    assert.equal(memberStat.spentSeconds, 450);
  });

  it("debits usage that started before a later task edit", async () => {
    const { owner, member, path } = await setupGroup();
    await request(`${path}/balance-policy`, {
      actor: owner.id,
      method: "PUT",
      body: { enabled: true, appIds: ["com.whatsapp"], effect: "block", startingBalanceMinutes: 26 },
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    const usageStart = new Date();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await request(`${path}/tasks`, {
      actor: owner.id,
      method: "POST",
      body: { title: "Walk", description: "Walk 10 steps", rewardMinutes: 5, minMemberApprovals: 1, minSteps: 10 },
      status: 201,
    });

    await request(`${path}/usage`, {
      actor: member.id,
      method: "POST",
      body: { eventId: "wa-1", appId: "com.whatsapp", startedAt: usageStart.toISOString(), durationSeconds: 600 },
    });
    const balance = await request(`${path}/balance`, { actor: member.id });
    assert.equal(balance.balanceSeconds, 26 * 60 - 600);
  });

  it("logs balance exceeded usage when effect is log", async () => {
    const { owner, member, path } = await setupGroup();
    await request(`${path}/balance-policy`, {
      actor: owner.id,
      method: "PUT",
      body: {
        enabled: true,
        appIds: ["com.zhiliaoapp.musically"],
        effect: "log",
        startingBalanceMinutes: 0,
      },
    });

    const usageEvent = await request(`${path}/usage`, {
      actor: member.id,
      method: "POST",
      body: {
        eventId: "tiktok-1",
        appId: "com.zhiliaoapp.musically",
        startedAt: new Date(Date.now() + 1_000).toISOString(),
        durationSeconds: 180,
      },
    });
    assert.equal(usageEvent.balancePolicyLogged, true);

    const evalLog = await request(`${path}/rules/evaluate`, { actor: member.id, method: "POST", body: {} });
    assert.deepEqual(evalLog.blockedAppIds, []);
    assert.equal(
      evalLog.decisions.some((d) => d.source === "balance" && d.effect === "log"),
      true,
    );

    const stats = await request(`${path}/stats`, { actor: member.id });
    assert.equal(stats.balanceExceededUsage.length, 1);
    assert.equal(stats.balanceExceededUsage[0].durationSeconds, 180);
  });
});
