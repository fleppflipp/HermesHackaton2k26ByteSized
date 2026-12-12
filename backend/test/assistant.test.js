import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { after, before, beforeEach, describe, it } from "node:test";
import mongoose from "mongoose";
import { pino } from "pino";
import { createApp } from "../src/app.ts";
import { AppUsageEventModel } from "../src/models/appUsageEvent.model.ts";
import { AssistantActionModel } from "../src/models/assistantAction.model.ts";
import { GroupModel } from "../src/models/group.model.ts";
import { SessionModel } from "../src/models/session.model.ts";
import { UserModel } from "../src/models/user.model.ts";
import { createAssistant } from "../src/services/assistant.service.ts";

const mongoUri = process.env.TEST_MONGO_URI ?? "mongodb://127.0.0.1:27017";
const dbName = `hermes_assistant_test_${randomBytes(8).toString("hex")}`;
const logger = pino({ level: "silent" });
const instagram = "com.instagram.android";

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

const toolCall = (name, args, id = `call_${randomBytes(3).toString("hex")}`) => ({
  role: "assistant",
  content: null,
  tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }],
});
const text = (content) => ({ role: "assistant", content, refusal: null });
const lastToolOutput = (body) => JSON.parse(body.messages.at(-1).content);

describe("helper assistant", () => {
  const sessions = new Map();
  let llm;
  let api;
  let disabledApi;
  let requests;
  let script;

  before(async () => {
    await mongoose.connect(mongoUri, { dbName, serverSelectionTimeoutMS: 5_000 });
    await Promise.all([UserModel.init(), GroupModel.init(), AssistantActionModel.init(), AppUsageEventModel.init()]);
    llm = createServer(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks).toString());
      requests.push({ url: req.url, body });
      const message = (script.length > 1 ? script.shift() : script[0])(body);
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          id: "x",
          object: "chat.completion",
          created: 0,
          model: "m",
          choices: [{ index: 0, finish_reason: message.tool_calls ? "tool_calls" : "stop", message }],
          usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
        }),
      );
    });
    const assistant = createAssistant(
      { endpoint: await listen(llm), apiKey: "test-key", deployment: "agent-deployment" },
      logger,
    );
    const verifyGoogle = async () => undefined;
    api = createServer(createApp(logger, { verifyGoogle, assistant }));
    disabledApi = createServer(createApp(logger, { verifyGoogle }));
    api.baseUrl = await listen(api);
    disabledApi.baseUrl = await listen(disabledApi);
  });

  after(async () => {
    await Promise.all([close(api), close(disabledApi), close(llm)]);
    if (mongoose.connection.name === dbName && mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
    }
    await mongoose.disconnect();
  });

  beforeEach(() => {
    requests = [];
  });

  async function addUser(displayName) {
    const user = await UserModel.create({ displayName });
    const token = randomBytes(32).toString("base64url");
    await SessionModel.create({
      tokenHash: createHash("sha256").update(token).digest("hex"),
      userId: user._id,
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    sessions.set(user.id, token);
    return user;
  }

  async function call(path, { actor, body, server = api, status = 200 } = {}) {
    const response = await fetch(`${server.baseUrl}/api/assistant${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${sessions.get(actor.id)}`, "Content-Type": "application/json" },
      body: JSON.stringify(body ?? {}),
    });
    const result = await response.json();
    assert.equal(response.status, status, `${path}: ${JSON.stringify(result)}`);
    return result;
  }

  const ask = (actor, content, options = {}) =>
    call("/messages", {
      actor,
      body: { messages: [{ role: "user", content }], timeZone: "Europe/Budapest" },
      ...options,
    });

  async function groupOf(owner, member) {
    const joinedAt = new Date(Date.now() - 7 * 86_400_000);
    return GroupModel.create({
      name: "Flatmates",
      members: [
        { userId: owner._id, role: "owner", joinedAt },
        { userId: member._id, role: "member", joinedAt },
      ],
    });
  }

  it("answers a stats question through read tools without proposing an action", async () => {
    const owner = await addUser("Rix");
    const bence = await addUser("Bence");
    const group = await groupOf(owner, bence);
    await AppUsageEventModel.create({
      groupId: group._id,
      userId: bence._id,
      eventId: "e1",
      appId: instagram,
      startedAt: new Date(Date.now() - 3_600_000),
      durationSeconds: 3_600,
      policyEvaluated: true,
      locationLogRuleIds: [],
      pendingTaskLogIds: [],
    });
    script = [
      () =>
        toolCall("get_group_stats", {
          groupId: "flatmates",
          from: new Date(Date.now() - 3 * 86_400_000).toISOString(),
          to: null,
          member: "bence",
          appId: instagram,
        }),
      () => text("Bence used Instagram for 1 h in the last 3 days."),
    ];

    const result = await ask(owner, "How much Instagram did Bence use in the last 3 days?");
    assert.deepEqual(result, { reply: "Bence used Instagram for 1 h in the last 3 days.", action: null });

    assert.equal(requests.length, 2);
    const first = requests[0];
    assert.equal(first.url, "/chat/completions");
    assert.equal(first.body.model, "agent-deployment");
    assert.equal(first.body.parallel_tool_calls, false);
    assert.equal(first.body.reasoning_effort, undefined);
    assert(first.body.tools.every((tool) => tool.function.strict === true));
    assert.match(first.body.messages[1].content, /Europe\/Budapest/);
    assert.match(first.body.messages[1].content, new RegExp(owner.id));

    const stats = lastToolOutput(requests[1].body);
    assert.deepEqual(stats.members, [
      {
        userId: bence.id,
        displayName: "Bence",
        screenTime: "1 h 0 min",
        apps: [{ appId: instagram, time: "1 h 0 min" }],
        tasksCompleted: 0,
        earnedMinutes: 0,
        balance: "0 min",
      },
    ]);
  });

  it("returns validation errors to the model, saves the corrected plan, and runs it only on confirm", async () => {
    const owner = await addUser("Rix");
    const stranger = await addUser("Stranger");
    const steps = (minMemberApprovals) => [
      { type: "create_group", name: "My fRIENDS", description: "" },
      {
        type: "create_task",
        groupId: "new_group",
        title: "Finish homework",
        description: "Finish your homework.",
        cadence: "once",
        rewardMinutes: 30,
        minMemberApprovals,
        minSteps: null,
        pendingAppPolicy: { appIds: [instagram], effect: "block" },
      },
      { type: "create_invite", groupId: "new_group" },
    ];
    script = [
      () => toolCall("propose_actions", { message: "Ready?", steps: steps(2) }),
      (body) => {
        const output = lastToolOutput(body);
        assert.equal(output.ok, false);
        assert.deepEqual(
          output.errors.map(({ step, code }) => [step, code]),
          [[2, "INVALID_APPROVAL_THRESHOLD"]],
        );
        return toolCall("propose_actions", { message: "Approvals set to 0. Confirm?", steps: steps(0) });
      },
    ];

    const result = await ask(
      owner,
      "create a group My fRIENDS, invite Bence and Csabi, homework task, block instagram",
    );
    assert.equal(requests.length, 2);
    assert.equal(result.reply, "Approvals set to 0. Confirm?");
    assert.deepEqual(result.action.summary, [
      "Create group “My fRIENDS”",
      `Add once task “Finish homework” (+30 min; blocks ${instagram} until done) to “My fRIENDS”`,
      "Create an invite link for “My fRIENDS”",
    ]);
    assert.equal(await GroupModel.countDocuments({ name: "My fRIENDS" }), 0);

    await call(`/actions/${result.action.id}/confirm`, { actor: stranger, status: 404 });
    const { results } = await call(`/actions/${result.action.id}/confirm`, { actor: owner });
    assert.deepEqual(
      results.map(({ step, ok, type }) => [step, ok, type]),
      [
        [1, true, "create_group"],
        [2, true, "create_task"],
        [3, true, "create_invite"],
      ],
    );
    assert.match(results[2].invite.token, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(results[2].invite.url, `${api.baseUrl}/invite#${results[2].invite.token}`);

    const group = await GroupModel.findById(results[0].group.id).select("+invite").lean();
    assert.equal(group.name, "My fRIENDS");
    assert(group.members[0].userId.equals(owner._id));
    assert.equal(group.tasks[0].title, "Finish homework");
    assert.equal(group.tasks[0].minMemberApprovals, 0);
    assert.deepEqual(group.tasks[0].pendingAppPolicy, { appIds: [instagram], effect: "block" });
    assert(group.invite.tokenHash);

    const repeated = await call(`/actions/${result.action.id}/confirm`, { actor: owner, status: 404 });
    assert.equal(repeated.code, "ACTION_NOT_FOUND");
  });

  it("lets the model explain a permission error it cannot fix", async () => {
    const owner = await addUser("Rix");
    const bence = await addUser("Bence");
    const group = await groupOf(owner, bence);
    script = [
      () =>
        toolCall("propose_actions", {
          message: "Confirm?",
          steps: [
            {
              type: "create_task",
              groupId: group.id,
              title: "Read",
              description: "Read 20 pages",
              cadence: "daily",
              rewardMinutes: 20,
              minMemberApprovals: 0,
              minSteps: null,
              pendingAppPolicy: null,
            },
          ],
        }),
      (body) => {
        assert.equal(lastToolOutput(body).errors[0].code, "GROUP_OWNER_REQUIRED");
        return text("Only the owner of Flatmates can add tasks.");
      },
    ];

    const result = await ask(bence, "add a daily reading task to Flatmates");
    assert.deepEqual(result, { reply: "Only the owner of Flatmates can add tasks.", action: null });
    assert.equal((await GroupModel.findById(group._id).lean()).tasks.length, 0);
  });

  it("stops after 6 model calls", async () => {
    const owner = await addUser("Rix");
    script = [() => toolCall("list_my_groups", {})];
    const result = await ask(owner, "loop forever");
    assert.equal(requests.length, 6);
    assert.equal(result.action, null);
    assert.match(result.reply, /couldn't finish/);
  });

  it("rejects bad requests and reports when the assistant is not configured", async () => {
    const owner = await addUser("Rix");
    const invalid = await call("/messages", {
      actor: owner,
      body: { messages: [{ role: "assistant", content: "hi" }] },
      status: 400,
    });
    assert.equal(invalid.code, "VALIDATION_ERROR");
    const disabled = await ask(owner, "hello", { server: disabledApi, status: 503 });
    assert.equal(disabled.code, "ASSISTANT_DISABLED");
    assert.equal(requests.length, 0);
  });
});
