import { model, Schema } from "mongoose";
import type { AppPolicy, BalancePolicy, Group, GroupMember, GroupRule, GroupTask, Position } from "../types/social.js";
import { avatarSchema } from "./user.model.js";

const memberSchema = new Schema<GroupMember>(
  {
    userId: { type: Schema.Types.ObjectId, required: true },
    role: { type: String, enum: ["owner", "member"], required: true },
    joinedAt: { type: Date, required: true },
  },
  { _id: false },
);

const appPolicySchema = new Schema<AppPolicy>(
  {
    appIds: { type: [String], required: true },
    effect: { type: String, enum: ["block", "log"], required: true },
  },
  { _id: false },
);

const balancePolicySchema = new Schema<BalancePolicy>(
  {
    enabled: { type: Boolean, required: true },
    appIds: { type: [String], required: true },
    effect: { type: String, enum: ["block", "log"], required: true },
    startingBalanceMinutes: { type: Number, required: true, default: 0 },
  },
  { _id: false },
);

const taskSchema = new Schema<GroupTask>({
  title: { type: String, required: true },
  description: { type: String, required: true },
  cadence: { type: String, enum: ["once", "daily"], required: true },
  rewardMinutes: { type: Number, required: true },
  minMemberApprovals: { type: Number, required: true },
  minSteps: Number,
  pendingAppPolicy: appPolicySchema,
  enabled: { type: Boolean, required: true },
});

const positionSchema = new Schema<Position>(
  {
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true },
  },
  { _id: false },
);

const ruleConfigSchema = new Schema(
  {
    position: positionSchema,
    radiusMeters: Number,
    bounds: {
      type: new Schema({ southWest: positionSchema, northEast: positionSchema }, { _id: false }),
      default: undefined,
    },
    userIds: { type: [Schema.Types.ObjectId], default: undefined },
    minMembers: Number,
  },
  { _id: false },
);

const ruleSchema = new Schema<GroupRule>({
  name: { type: String, required: true },
  type: { type: String, enum: ["location", "togetherness"], required: true },
  appIds: { type: [String], required: true },
  effect: { type: String, enum: ["block", "log"], required: true },
  config: { type: ruleConfigSchema, required: true },
  enabled: { type: Boolean, required: true },
});

const inviteSchema = new Schema<NonNullable<Group["invite"]>>(
  {
    tokenHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
  },
  { _id: false },
);

const groupSchema = new Schema<Group>(
  {
    name: { type: String, required: true },
    description: { type: String, default: "" },
    avatar: avatarSchema,
    soloOwnerId: { type: Schema.Types.ObjectId, unique: true, sparse: true },
    members: { type: [memberSchema], required: true },
    invite: { type: inviteSchema, select: false },
    tasks: [taskSchema],
    rules: [ruleSchema],
    balancePolicy: balancePolicySchema,
    policyUpdatedAt: Date,
    balancePolicyUpdatedAt: Date,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

groupSchema.index({ "members.userId": 1 });
groupSchema.index({ "invite.tokenHash": 1 }, { unique: true, sparse: true });

export const GroupModel = model("Group", groupSchema, "groups");
