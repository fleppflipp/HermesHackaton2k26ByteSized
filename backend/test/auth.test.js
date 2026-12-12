import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { after, before, describe, it } from "node:test";
import mongoose from "mongoose";
import { pino } from "pino";
import { createApp } from "../src/app.ts";
import { AuthNonceModel } from "../src/models/authNonce.model.ts";
import { SessionModel } from "../src/models/session.model.ts";
import { UserModel } from "../src/models/user.model.ts";

describe("authentication", () => {
  const dbName = `hermes_auth_test_${randomBytes(8).toString("hex")}`;
  let server, base;
  before(async () => {
    await mongoose.connect(process.env.TEST_MONGO_URI ?? "mongodb://127.0.0.1:27017", {
      dbName,
      serverSelectionTimeoutMS: 5000,
    });
    await Promise.all([UserModel.init(), SessionModel.init(), AuthNonceModel.init()]);
    server = createServer(createApp(pino({ level: "silent" }), { verifyGoogle: async (token) => JSON.parse(token) }));
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    base = `http://127.0.0.1:${server.address().port}/api`;
  });
  after(async () => {
    if (server?.listening) {
      server.close();
      await once(server, "close");
    }
    if (mongoose.connection.name === dbName && mongoose.connection.readyState === 1)
      await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  async function request(path, { method = "GET", body, token, headers = {} } = {}) {
    const response = await fetch(base + path, {
      method,
      headers: {
        ...headers,
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(body && { "Content-Type": "application/json" }),
      },
      body: body && JSON.stringify(body),
    });
    return { status: response.status, body: response.status === 204 ? null : await response.json() };
  }
  async function login(sub, name = "Name") {
    const {
      body: { nonce },
    } = await request("/auth/nonce", { method: "POST", body: {} });
    return request("/auth/google", { method: "POST", body: { idToken: JSON.stringify({ sub, name, nonce }) } });
  }
  it("consumes nonces once, creates one user concurrently, and preserves profiles", async () => {
    const {
      body: { nonce },
    } = await request("/auth/nonce", { method: "POST", body: {} });
    const body = { idToken: JSON.stringify({ sub: "same", nonce, name: "First" }) };
    const responses = await Promise.all([
      request("/auth/google", { method: "POST", body }),
      request("/auth/google", { method: "POST", body }),
    ]);
    assert.deepEqual(responses.map((r) => r.status).sort(), [200, 401]);
    const logins = await Promise.all(Array.from({ length: 5 }, () => login("same", "Changed")));
    assert(logins.every((r) => r.status === 200 && r.body.user.displayName === "First"));
    assert.equal(await UserModel.countDocuments({ authId: "google:same" }), 1);
    assert.notEqual((await login("another", "First")).body.user.id, logins[0].body.user.id);
  });
  it("enforces session identity, expiry and logout", async () => {
    const one = (await login("session")).body;
    const two = (await login("session")).body;
    assert.equal((await request("/groups", { headers: { "X-User-Id": one.user.id } })).status, 401);
    assert.equal((await request("/auth/me", { token: one.sessionToken })).body.user.id, one.user.id);
    assert.equal((await request("/auth/logout", { method: "POST", token: one.sessionToken })).status, 204);
    assert.equal((await request("/auth/me", { token: one.sessionToken })).status, 401);
    await SessionModel.updateMany(
      { userId: new mongoose.Types.ObjectId(two.user.id) },
      { $set: { expiresAt: new Date(0) } },
    );
    assert.equal((await request("/auth/me", { token: two.sessionToken })).status, 401);
    const three = (await login("session")).body;
    const four = (await login("session")).body;
    assert.equal((await request("/auth/logout-all", { method: "POST", token: three.sessionToken })).status, 204);
    assert.equal((await request("/auth/me", { token: four.sessionToken })).status, 401);
  });
  it("protects social routes and ignores forged actor headers", async () => {
    const first = (await login("first-user")).body;
    const outsider = (await login("outside-user")).body;
    const id = first.user.id;
    const group = "507f1f77bcf86cd799439011";
    const routes = [
      ["PUT", "/users/me"],
      ["PUT", "/users/me/avatar"],
      ["GET", "/groups"],
      ["POST", "/groups"],
      ["POST", "/groups/join"],
      ["GET", `/groups/${group}`],
      ["PUT", `/groups/${group}`],
      ["POST", `/groups/${group}/invite`],
      ["DELETE", `/groups/${group}/invite`],
      ["GET", `/groups/${group}/avatar`],
      ["PUT", `/groups/${group}/avatar`],
      ["POST", `/groups/${group}/tasks`],
      ["PUT", `/groups/${group}/tasks/${group}`],
      ["POST", `/groups/${group}/tasks/${group}/submissions`],
      ["GET", `/groups/${group}/submissions`],
      ["POST", `/groups/${group}/submissions/${group}/review`],
      ["POST", `/groups/${group}/submissions/${group}/approvals`],
      ["POST", `/groups/${group}/rules`],
      ["PUT", `/groups/${group}/rules/${group}`],
      ["POST", `/groups/${group}/rules/evaluate`],
      ["POST", `/groups/${group}/usage`],
      ["GET", `/groups/${group}/stats`],
    ];
    for (const [method, path] of routes) {
      assert.equal((await request(path, { method, headers: { "X-User-Id": id } })).status, 401, path);
    }
    assert.equal(
      (await request(`/users/${id}`, { token: outsider.sessionToken, headers: { "X-User-Id": id } })).status,
      404,
    );
    assert.equal((await request(`/users/${id}/avatar`, { token: outsider.sessionToken })).status, 404);
    assert.equal((await request(`/users/${id}`, { token: first.sessionToken })).status, 200);
  });
});
