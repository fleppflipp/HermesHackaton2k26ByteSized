import assert from "node:assert/strict";
import { it } from "node:test";
import { Types } from "mongoose";
import { GroupModel } from "../src/models/group.model.ts";
import { matchingLocationRules } from "../src/services/rule.service.ts";
import { groupRuleSchema } from "../src/validators/group.validators.ts";

const member = new Types.ObjectId();
const other = new Types.ObjectId();
const bounds = {
  southWest: { latitude: 46, longitude: 23 },
  northEast: { latitude: 47, longitude: 24 },
};
const input = {
  name: "Campus",
  type: "location",
  effect: "block",
  appIds: ["com.example.app"],
  config: { bounds, userIds: [member.toString()] },
};
const rule = { ...groupRuleSchema.parse(input), _id: new Types.ObjectId() };

it("matches rectangle interiors and edges only for selected members", () => {
  for (const position of [{ latitude: 46.5, longitude: 23.5 }, bounds.southWest, bounds.northEast]) {
    assert.equal(matchingLocationRules([rule], member, position).length, 1);
    assert.deepEqual(matchingLocationRules([rule], other, position), []);
  }
  for (const position of [
    { latitude: 45.99, longitude: 23.5 },
    { latitude: 47.01, longitude: 23.5 },
    { latitude: 46.5, longitude: 22.99 },
    { latitude: 46.5, longitude: 24.01 },
  ])
    assert.deepEqual(matchingLocationRules([rule], member, position), []);
  assert.deepEqual(matchingLocationRules([rule], member), []);
  assert.deepEqual(matchingLocationRules([{ ...rule, enabled: false }], member, bounds.southWest), []);
  assert.equal(matchingLocationRules([{ ...rule, effect: "log" }], member, bounds.southWest)[0].effect, "log");
});

it("rejects inverted, empty, out-of-range and mixed circle/rectangle configurations", () => {
  for (const config of [
    { bounds: { southWest: bounds.northEast, northEast: bounds.southWest } },
    { bounds: { southWest: bounds.southWest, northEast: bounds.southWest } },
    { bounds: { ...bounds, northEast: { latitude: 91, longitude: 24 } } },
    { bounds, position: bounds.southWest, radiusMeters: 100 },
  ])
    assert.equal(
      groupRuleSchema.safeParse({ ...input, config: { ...config, userIds: [member.toString()] } }).success,
      false,
    );
});

it("preserves rectangular zones through the Mongoose schema and keeps legacy circles working", async () => {
  const circle = { ...rule, config: { position: bounds.southWest, radiusMeters: 100, userIds: [member] } };
  const group = new GroupModel({
    name: "Group",
    members: [{ userId: member, role: "owner", joinedAt: new Date() }],
    rules: [rule, circle],
  });
  await group.validate();
  const stored = group.toObject().rules;
  assert.deepEqual(stored[0].config.bounds, bounds);
  assert.equal(matchingLocationRules(stored, member, bounds.southWest).length, 2);
  assert.deepEqual(matchingLocationRules([stored[1]], member, bounds.northEast), []);
});
