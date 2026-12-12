import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { execFile } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join as pathJoin } from "node:path";
import { promisify } from "node:util";
import { after, before, describe, it } from "node:test";
import ffmpegPath from "ffmpeg-static";
import mongoose from "mongoose";
import { pino } from "pino";
import { createApp } from "../src/app.ts";
import { AppUsageEventModel } from "../src/models/appUsageEvent.model.ts";
import { PROOF_STORAGE_DIR } from "../src/config/proof.config.ts";
import { GroupModel } from "../src/models/group.model.ts";
import { ProofFileModel } from "../src/models/proofFile.model.ts";
import { TaskSubmissionModel } from "../src/models/taskSubmission.model.ts";
import { UserModel } from "../src/models/user.model.ts";
import { SessionModel } from "../src/models/session.model.ts";
import { createProofReviewer } from "../src/services/proofReviewer.service.ts";

const mongoUri = process.env.TEST_MONGO_URI ?? "mongodb://127.0.0.1:27017";
const dbName = `hermes_social_test_${randomBytes(8).toString("hex")}`;
const logger = pino({ level: "silent" });
const sessions = new Map();
const steps = (stepCount) => ({ proof: { type: "step_count", stepCount } });
const run = promisify(execFile);
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAen63NgAAAAASUVORK5CYII=",
  "base64",
);

const uniquePng = () => Buffer.concat([png, randomBytes(16)]);

async function makeVideo(dir, name, seconds, rate = 5) {
  const path = pathJoin(dir, name);
  await run(ffmpegPath, [
    "-y",
    "-loglevel",
    "error",
    "-f",
    "lavfi",
    "-i",
    `testsrc=duration=${seconds}:size=320x240:rate=${rate}`,
    "-pix_fmt",
    "yuv420p",
    path,
  ]);
  return path;
}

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
        ...(actor && { Authorization: `Bearer ${sessions.get(actor)}` }),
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
  let videoDir;
  let nextVerdict;
  const reviewed = [];

  before(async () => {
    videoDir = await mkdtemp(pathJoin(tmpdir(), "proof-test-"));
    await mongoose.connect(mongoUri, { dbName, serverSelectionTimeoutMS: 5_000 });
    await Promise.all([
      UserModel.init(),
      GroupModel.init(),
      TaskSubmissionModel.init(),
      AppUsageEventModel.init(),
      ProofFileModel.init(),
    ]);
    server = createServer(
      createApp(logger, {
        verifyGoogle: async () => undefined,
        reviewer: async (_task, media) => {
          reviewed.push(media);
          return nextVerdict;
        },
      }),
    );
    request = client(await listen(server));
  });

  after(async () => {
    await close(server);
    await rm(videoDir, { recursive: true, force: true });
    if (mongoose.connection.name === dbName && mongoose.connection.readyState === 1) {
      const ids = (await ProofFileModel.find().select("_id").lean()).map(({ _id }) => _id.toString());
      const stored = await readdir(PROOF_STORAGE_DIR).catch(() => []);
      await Promise.all(
        stored.filter((name) => ids.includes(name.split(".")[0])).map((name) => rm(pathJoin(PROOF_STORAGE_DIR, name))),
      );
    }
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

  it("isolates solo tasks and keeps them out of group lists", async () => {
    const { id: actor } = await addUser("Solo");
    const other = await addUser("Other");
    const open = () => request("/groups/solo", { actor, method: "PUT" });
    const solo = await open();
    assert.deepEqual(await open(), solo);
    assert.deepEqual(await request("/groups", { actor }), []);
    const path = "/groups/" + solo.id;
    await request(path + "/invite", { actor, method: "POST", status: 403 });
    const body = { title: "Walk", description: "Walk 500 steps", minSteps: 500, rewardMinutes: 15 };
    const task = await request(path + "/tasks", { actor, method: "POST", body, status: 201 });
    await request(path + "/tasks/" + task._id + "/submissions", { actor, method: "POST", body: steps(500) });
    const view = path + "/submissions?view=tasks";
    const [submission] = await request(view, { actor });
    assert.equal(submission.status, "approved");
    assert.equal(submission.taskSnapshot.rewardMinutes, 15);
    await request(view, { actor: other.id, status: 403 });
  });

  it("creates, joins and scopes groups, and stores binary user and group avatars", async () => {
    const { owner, member, outsider, group, path, token } = await createGroup();
    await request("/health");
    await request("/groups", { status: 401 });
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
    assert.deepEqual(await request(`/users/${member.id}/avatar`, { actor: owner.id }), png);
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
    const body = {
      title: "Walk",
      description: "Walk at least ten steps",
      minSteps: 10,
      minMemberApprovals: 2,
      rewardMinutes: 30,
    };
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

  function upload(path, actor, type, body, contentType, status = 201) {
    return request(`${path}/proofs?type=${type}`, { actor, method: "POST", body, contentType, status });
  }

  async function addTaskTo(path, actor, extra = {}) {
    return request(`${path}/tasks`, {
      actor,
      method: "POST",
      status: 201,
      body: { title: "Clean up", description: "Show the cleared desk", rewardMinutes: 5, ...extra },
    });
  }

  it("uploads, serves, deduplicates and scopes image proof files", async () => {
    const { owner, member, outsider, path, token } = await createGroup();
    await join(member.id, token);
    const image = uniquePng();
    const saved = await upload(path, owner.id, "screenshot", image, "image/png");
    assert.match(saved.fileId, /^[a-f0-9]{24}$/);
    assert.equal(saved.sizeBytes, image.length);
    assert.equal(saved.durationSeconds, undefined);
    assert.equal(saved.url, `/api${path}/proofs/${saved.fileId}`);
    assert.equal((await upload(path, owner.id, "screenshot", image, "image/png", 409)).code, "PROOF_REUSED");
    await upload(path, member.id, "screenshot", image, "image/png");
    const viewUrl = `${path}/proofs/${saved.fileId}`;
    assert.deepEqual(await request(viewUrl, { actor: member.id }), image);
    assert.equal((await request(viewUrl, { actor: outsider.id, status: 403 })).code, "GROUP_MEMBERSHIP_REQUIRED");
    const missing = await request(`${path}/proofs/${"a".repeat(24)}`, { actor: owner.id, status: 404 });
    assert.equal(missing.code, "PROOF_FILE_NOT_FOUND");
    const mismatch = await upload(path, owner.id, "screenshot", uniquePng(), "image/jpeg", 415);
    assert.equal(mismatch.code, "INVALID_PROOF_FILE");
    await upload(path, owner.id, "selfie", uniquePng(), "image/png", 400);
    await upload(path, outsider.id, "screenshot", uniquePng(), "image/png", 403);
    await upload(path, owner.id, "screenshot", uniquePng(), "video/mp4", 415);
  });

  it("validates videos, stores their duration and samples frames for the reviewer", async () => {
    const { owner, path } = await createGroup();
    const short = await makeVideo(videoDir, "short.mp4", 10);
    const medium = await makeVideo(videoDir, "medium.mp4", 20);
    const long = await makeVideo(videoDir, "long.mp4", 70, 1);
    const tiny = await makeVideo(videoDir, "tiny.mp4", 0.5);
    const fake = Buffer.concat([Buffer.alloc(4), Buffer.from("ftypisom"), randomBytes(64)]);
    await writeFile(pathJoin(videoDir, "fake.mp4"), fake);
    const [shortData, mediumData, longData, tinyData] = await Promise.all(
      [short, medium, long, tiny].map((file) => readFile(file)),
    );
    assert.equal((await upload(path, owner.id, "video", longData, "video/mp4", 422)).code, "VIDEO_TOO_LONG");
    assert.equal((await upload(path, owner.id, "video", tinyData, "video/mp4", 422)).code, "VIDEO_TOO_SHORT");
    assert.equal((await upload(path, owner.id, "video", fake, "video/mp4", 422)).code, "UNREADABLE_VIDEO");
    assert.equal((await upload(path, owner.id, "video", png, "video/mp4", 415)).code, "INVALID_PROOF_FILE");

    const shortFile = await upload(path, owner.id, "video", shortData, "video/mp4");
    assert(Math.abs(shortFile.durationSeconds - 10) < 0.5);
    const served = await request(`${path}/proofs/${shortFile.fileId}`, { actor: owner.id });
    assert.deepEqual(served, shortData);
    await upload(path, owner.id, "video&speedMultiplier=2", mediumData, "video/mp4", 400);
    await upload(path, owner.id, "video&speedMultiplier=0&originalDurationSeconds=60", mediumData, "video/mp4", 400);
    const invalid = await upload(
      path,
      owner.id,
      "video&speedMultiplier=2&originalDurationSeconds=60",
      mediumData,
      "video/mp4",
      422,
    );
    assert.equal(invalid.code, "INVALID_TIMELAPSE");
    const mediumFile = await upload(
      path,
      owner.id,
      "screen_recording&speedMultiplier=2.5&originalDurationSeconds=50",
      mediumData,
      "video/mp4",
    );
    assert.deepEqual(mediumFile.timelapse, { originalDurationSeconds: 50, speedMultiplier: 2.5 });

    const shortTask = await addTaskTo(path, owner.id);
    const mediumTask = await addTaskTo(path, owner.id);
    nextVerdict = { status: "approved", reason: "Clear progress.", confidence: "high" };
    reviewed.length = 0;
    const approved = await request(`${path}/tasks/${shortTask._id}/submissions`, {
      actor: owner.id,
      method: "POST",
      body: { proof: { type: "video", fileId: shortFile.fileId } },
    });
    await request(`${path}/tasks/${mediumTask._id}/submissions`, {
      actor: owner.id,
      method: "POST",
      body: { proof: { type: "screen_recording", fileId: mediumFile.fileId } },
    });
    assert.equal(approved.aiStatus, "approved");
    const [shortMedia, mediumMedia] = reviewed;
    assert.equal(shortMedia.type, "video");
    assert.equal(shortMedia.frames.length, 3);
    assert.equal(mediumMedia.type, "screen_recording");
    assert.deepEqual(mediumMedia.timelapse, mediumFile.timelapse);
    assert.equal(mediumMedia.frames.length, 5);
    assert(shortMedia.frames.every(({ jpeg }) => jpeg[0] === 0xff && jpeg[1] === 0xd8));
    assert.equal(shortMedia.frames[0].timestampSeconds, 0);
  });

  it("reviews media proofs with the injected reviewer, keeps failures pending and rejects bad proof references", async () => {
    const { owner, member, outsider, path, token } = await createGroup();
    await join(member.id, token);
    const task = await addTaskTo(path, owner.id);
    const submit = (taskId, actor, proof, status = 200) =>
      request(`${path}/tasks/${taskId}/submissions`, { actor, method: "POST", body: { proof }, status });
    const pushImage = async (actor = owner.id) =>
      (await upload(path, actor, "screenshot", uniquePng(), "image/png")).fileId;

    const bad = await submit(task._id, owner.id, { type: "screenshot", fileId: "proof-for-reviewer" }, 400);
    assert.equal(bad.code, "VALIDATION_ERROR");
    const unknown = await submit(task._id, owner.id, { type: "screenshot", fileId: "b".repeat(24) }, 404);
    assert.equal(unknown.code, "PROOF_FILE_NOT_FOUND");
    const foreign = await pushImage(member.id);
    assert.equal(
      (await submit(task._id, owner.id, { type: "screenshot", fileId: foreign }, 404)).code,
      "PROOF_FILE_NOT_FOUND",
    );
    const first = await pushImage();
    const mismatch = await submit(task._id, owner.id, { type: "video", fileId: first }, 409);
    assert.equal(mismatch.code, "PROOF_TYPE_MISMATCH");

    nextVerdict = undefined;
    const pending = await submit(task._id, owner.id, { type: "screenshot", fileId: first });
    assert.equal(pending.aiStatus, "pending");
    assert.equal(pending.aiReason, undefined);
    const unavailable = await request(`${path}/submissions/${pending._id}/review`, {
      actor: owner.id,
      method: "POST",
      status: 503,
    });
    assert.equal(unavailable.code, "AI_REVIEW_UNAVAILABLE");
    nextVerdict = { status: "rejected", reason: "The desk is messy.", confidence: "high" };
    const rejected = await request(`${path}/submissions/${pending._id}/review`, { actor: owner.id, method: "POST" });
    assert.equal(rejected.status, "rejected");
    assert.equal(rejected.aiReason, "The desk is messy.");
    assert.equal(rejected.aiConfidence, "high");
    await request(`${path}/submissions/${pending._id}/review`, { actor: outsider.id, method: "POST", status: 403 });

    const other = await addTaskTo(path, owner.id);
    const reuse = await submit(other._id, owner.id, { type: "screenshot", fileId: first }, 409);
    assert.equal(reuse.code, "PROOF_FILE_USED");

    nextVerdict = { status: "approved", reason: "Tidy desk visible.", confidence: "medium" };
    const retried = await submit(task._id, owner.id, { type: "screenshot", fileId: await pushImage() });
    assert.equal(retried._id, pending._id);
    assert.equal(retried.attempt, 2);
    assert.equal(retried.status, "approved");
    assert.equal(retried.aiReason, "Tidy desk visible.");
    assert.equal(retried.aiConfidence, "medium");
    const stats = await request(`${path}/stats`, { actor: owner.id });
    assert.equal(stats.members.find(({ userId }) => userId === owner.id).earnedMinutes, 5);
  });

  it("judges step counts against the task's minimum without calling the reviewer", async () => {
    const { owner, path } = await createGroup();
    const noTarget = await addTaskTo(path, owner.id);
    const task = await addTaskTo(path, owner.id, { minSteps: 1000 });
    const submit = (taskId, stepCount, status = 200) =>
      request(`${path}/tasks/${taskId}/submissions`, {
        actor: owner.id,
        method: "POST",
        body: steps(stepCount),
        status,
      });
    reviewed.length = 0;
    assert.equal((await submit(noTarget._id, 1200, 409)).code, "STEP_TARGET_MISSING");
    const rejected = await submit(task._id, 800);
    assert.equal(rejected.status, "rejected");
    assert.equal(rejected.aiReason, "800 steps; this task needs 1000.");
    const approved = await submit(task._id, 1200);
    assert.equal(approved.status, "approved");
    assert.equal(approved.aiConfidence, "high");
    assert.equal(approved.aiReason, "1200 of 1000 required steps.");
    assert.equal(reviewed.length, 0);
    await request(`${path}/tasks/${task._id}`, {
      actor: owner.id,
      method: "PUT",
      body: { title: "Walk", description: "Walk", rewardMinutes: 5, minSteps: 0 },
      status: 400,
    });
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
        minSteps: 10,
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

  it("creates and updates rectangular location zones through HTTP", async () => {
    const { owner, member, outsider, path, token } = await createGroup();
    await join(member.id, token);
    const bounds = {
      southWest: { latitude: 46.76, longitude: 23.58 },
      northEast: { latitude: 46.78, longitude: 23.6 },
    };
    const body = {
      name: "Campus",
      type: "location",
      effect: "block",
      enabled: true,
      appIds: ["com.instagram.android"],
      config: { bounds, userIds: [member.id] },
    };
    await request(`${path}/rules`, { actor: member.id, method: "POST", body, status: 403 });
    await request(`${path}/rules`, { actor: outsider.id, method: "POST", body, status: 403 });
    const created = await request(`${path}/rules`, { actor: owner.id, method: "POST", body, status: 201 });
    assert.deepEqual(created.config.bounds, bounds);
    const group = await request(path, { actor: owner.id });
    assert.deepEqual(group.rules.find((rule) => rule._id === created._id).config.bounds, bounds);
    const evaluate = (actor, position) =>
      request(`${path}/rules/evaluate`, { actor, method: "POST", body: { position } });
    assert.deepEqual((await evaluate(member.id, bounds.southWest)).blockedAppIds, body.appIds);
    assert.deepEqual((await evaluate(owner.id, bounds.southWest)).blockedAppIds, []);
    assert.deepEqual((await evaluate(member.id, { latitude: 46.8, longitude: 23.59 })).blockedAppIds, []);
    await request(`${path}/rules/${created._id}`, {
      actor: owner.id,
      method: "PUT",
      body: { ...body, enabled: false },
    });
    assert.deepEqual((await evaluate(member.id, bounds.southWest)).blockedAppIds, []);
    await request(`${path}/rules/${created._id}`, {
      actor: owner.id,
      method: "PUT",
      body: { ...body, name: "Updated campus" },
    });
    assert.deepEqual((await evaluate(member.id, bounds.southWest)).blockedAppIds, body.appIds);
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

describe("Azure proof reviewer", () => {
  const task = { title: "Tidy desk", description: "Clear your desk", rewardMinutes: 10, minMemberApprovals: 0 };
  const screenshot = { type: "screenshot", mimeType: "image/png", data: png };
  let server;
  let url;
  let requests;
  let respond;

  before(async () => {
    server = createServer(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      requests.push({
        url: req.url,
        authorization: req.headers.authorization,
        body: JSON.parse(Buffer.concat(chunks).toString()),
      });
      respond(res, req.url);
    });
    url = await listen(server);
  });

  after(() => close(server));

  function reviewer() {
    requests = [];
    return createProofReviewer({ endpoint: url, apiKey: "test-key", deployment: "test-deployment" }, logger);
  }

  function reply(content) {
    return (res) => {
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          id: "x",
          object: "chat.completion",
          created: 0,
          model: "m",
          choices: [
            {
              index: 0,
              finish_reason: "stop",
              message: { role: "assistant", content: JSON.stringify(content), refusal: null },
            },
          ],
        }),
      );
    };
  }

  it("sends the screenshot as a structured-output chat completion and returns the verdict", async () => {
    respond = reply({ status: "approved", reason: `  ${"r".repeat(600)}  `, confidence: "high" });
    const verdict = await reviewer()(task, screenshot);
    assert.equal(verdict.status, "approved");
    assert.equal(verdict.confidence, "high");
    assert.equal(verdict.reason, "r".repeat(500));
    const [{ url: path, authorization, body }] = requests;
    assert.equal(path, "/chat/completions");
    assert.equal(authorization, "Bearer test-key");
    assert.equal(body.model, "test-deployment");
    assert.equal(body.response_format.type, "json_schema");
    const content = body.messages[1].content;
    assert.match(content[0].text, /Tidy desk/);
    const images = content.filter(({ type }) => type === "image_url");
    assert.equal(images.length, 1);
    assert(images[0].image_url.url.startsWith("data:image/png;base64,"));
  });

  it("labels every video frame in time order", async () => {
    respond = reply({ status: "rejected", reason: "Nothing changes.", confidence: "low" });
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
    const frames = [0, 5, 10].map((timestampSeconds) => ({ timestampSeconds, jpeg }));
    const verdict = await reviewer()(task, {
      type: "video",
      durationSeconds: 10.2,
      frames,
      timelapse: { originalDurationSeconds: 102, speedMultiplier: 10 },
    });
    assert.equal(verdict.status, "rejected");
    const content = requests[0].body.messages[1].content;
    assert.equal(content.filter(({ type }) => type === "image_url").length, 3);
    assert(content.some(({ text }) => text === "Frame 3 of 3 at t=10.0 s"));
    assert.match(content[0].text, /Video length 10\.2 s\. 3 frames follow/);
    assert.match(content[0].text, /Unverified client report: timelapse at 10x average speed from 102 s/);
  });

  it("returns undefined when the service fails or refuses", async () => {
    respond = (res) => {
      res.statusCode = 500;
      res.end("{}");
    };
    assert.equal(await reviewer()(task, screenshot), undefined);
    respond = (res) => {
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          id: "x",
          object: "chat.completion",
          created: 0,
          model: "m",
          choices: [
            {
              index: 0,
              finish_reason: "stop",
              message: { role: "assistant", content: null, refusal: "I cannot help." },
            },
          ],
        }),
      );
    };
    assert.equal(await reviewer()(task, screenshot), undefined);
  });
});
