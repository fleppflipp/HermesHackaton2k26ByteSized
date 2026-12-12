import { createHash, randomBytes } from "node:crypto";
import { Types } from "mongoose";
import { INVITE_LIFETIME_MS, MAX_GROUP_MEMBERS, MAX_GROUP_RULES, MAX_GROUP_TASKS } from "../config/social.config.js";
import { AppError } from "../errors/AppError.js";
import { GroupModel } from "../models/group.model.js";
import { UserModel } from "../models/user.model.js";
import type { Avatar, BalancePolicy, Group, GroupMember, GroupRule, GroupTask } from "../types/social.js";
import { requireUser, userProfile } from "./user.service.js";

type StoredGroup = Group & { _id: Types.ObjectId };
type GroupProfile = Pick<Group, "name" | "description">;
type GroupRuleInput =
  Omit<Extract<GroupRule, { type: "location" }>, "_id"> | Omit<Extract<GroupRule, { type: "togetherness" }>, "_id">;

function inviteHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function groupSummary(group: StoredGroup, member: GroupMember) {
  return {
    id: group._id.toString(),
    name: group.name,
    description: group.description,
    avatarUrl: group.avatar?.mimeType ? `/api/groups/${group._id.toString()}/avatar` : null,
    memberCount: group.members.length,
    role: member.role,
    createdAt: group.createdAt,
  };
}

export async function requireMembership(groupId: Types.ObjectId, userId: Types.ObjectId) {
  const group = await GroupModel.findById(groupId).lean();
  if (!group) throw new AppError(404, "Group not found", "GROUP_NOT_FOUND");
  const member = group.members.find((entry) => entry.userId.equals(userId));
  if (!member) throw new AppError(403, "Group membership is required", "GROUP_MEMBERSHIP_REQUIRED");
  return { group, member };
}

export async function requireOwner(groupId: Types.ObjectId, userId: Types.ObjectId) {
  const { group, member } = await requireMembership(groupId, userId);
  if (member.role !== "owner") throw new AppError(403, "Group ownership is required", "GROUP_OWNER_REQUIRED");
  return group;
}

export async function createGroup(userId: Types.ObjectId, profile: GroupProfile) {
  await requireUser(userId);
  const member = { userId, role: "owner", joinedAt: new Date() } satisfies GroupMember;
  const group = await GroupModel.create({ ...profile, members: [member] });
  return groupSummary(group, member);
}

export async function ensureSolo(userId: Types.ObjectId) {
  await requireUser(userId);
  const group = await GroupModel.findOneAndUpdate(
    { soloOwnerId: userId },
    { $setOnInsert: { name: "Solo", members: [{ userId, role: "owner", joinedAt: new Date() }] } },
    { upsert: true, returnDocument: "after" },
  ).lean();
  return { id: group._id.toString() };
}

export async function listGroups(userId: Types.ObjectId) {
  await requireUser(userId);
  const summaries = await GroupModel.find({ "members.userId": userId, soloOwnerId: { $exists: false } })
    .select("name description avatar.mimeType members createdAt")
    .sort({ createdAt: -1 })
    .lean();
  return summaries.flatMap((group) => {
    const member = group.members.find((entry) => entry.userId.equals(userId));
    return member ? [groupSummary(group, member)] : [];
  });
}

export async function getGroup(groupId: Types.ObjectId, userId: Types.ObjectId) {
  const { group, member } = await requireMembership(groupId, userId);
  const users = await UserModel.find({ _id: { $in: group.members.map((entry) => entry.userId) } }).lean();
  const profiles = new Map(users.map((user) => [user._id.toString(), userProfile(user)]));
  return {
    ...groupSummary(group, member),
    members: group.members.map((entry) => ({
      userId: entry.userId,
      role: entry.role,
      joinedAt: entry.joinedAt,
      profile: profiles.get(entry.userId.toString()),
    })),
    tasks: group.tasks,
    balancePolicy: group.balancePolicy ?? null,
    rules: group.rules.filter(
      (rule) =>
        member.role === "owner" ||
        rule.type === "togetherness" ||
        rule.config.userIds.some((target) => target.equals(userId)),
    ),
  };
}

export async function updateGroup(groupId: Types.ObjectId, userId: Types.ObjectId, profile: GroupProfile) {
  await requireOwner(groupId, userId);
  await GroupModel.updateOne({ _id: groupId }, { $set: profile });
}

// The token stays in the fragment so the landing page reads it without sending it to the server.
export async function createInvite(groupId: Types.ObjectId, userId: Types.ObjectId, linkOrigin: string) {
  const group = await requireOwner(groupId, userId);
  if (group.soloOwnerId) throw new AppError(403, "Solo tasks are private", "SOLO_INVITE_FORBIDDEN");
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + INVITE_LIFETIME_MS);
  await GroupModel.updateOne({ _id: groupId }, { $set: { invite: { tokenHash: inviteHash(token), expiresAt } } });
  return { token, url: `${linkOrigin}/invite#${token}`, expiresAt };
}

export async function revokeInvite(groupId: Types.ObjectId, userId: Types.ObjectId) {
  await requireOwner(groupId, userId);
  await GroupModel.updateOne({ _id: groupId }, { $unset: { invite: 1 } });
}

export async function joinGroup(userId: Types.ObjectId, token: string) {
  await requireUser(userId);
  const activeInvite = {
    soloOwnerId: { $exists: false },
    "invite.tokenHash": inviteHash(token),
    "invite.expiresAt": { $gt: new Date() },
  };
  const member = { userId, role: "member", joinedAt: new Date() } satisfies GroupMember;
  const joined = await GroupModel.findOneAndUpdate(
    { ...activeInvite, "members.userId": { $ne: userId }, [`members.${MAX_GROUP_MEMBERS - 1}`]: { $exists: false } },
    { $push: { members: member } },
    { returnDocument: "after" },
  ).lean();
  if (joined) return groupSummary(joined, member);

  const group = await GroupModel.findOne(activeInvite).lean();
  if (!group) throw new AppError(404, "Invite not found or expired", "INVITE_NOT_FOUND");
  const existing = group.members.find((entry) => entry.userId.equals(userId));
  if (!existing) throw new AppError(409, "The group has reached its member limit", "GROUP_MEMBER_LIMIT");
  return groupSummary(group, existing);
}

export async function setGroupAvatar(groupId: Types.ObjectId, userId: Types.ObjectId, avatar: Avatar) {
  await requireOwner(groupId, userId);
  await GroupModel.updateOne({ _id: groupId }, { $set: { avatar } });
}

export async function getGroupAvatar(groupId: Types.ObjectId, userId: Types.ObjectId) {
  await requireMembership(groupId, userId);
  const group = await GroupModel.findById(groupId).select("+avatar.data");
  if (!group?.avatar?.data) throw new AppError(404, "Avatar not found", "AVATAR_NOT_FOUND");
  return group.avatar;
}

export function checkApprovalThreshold(memberCount: number, minMemberApprovals: number) {
  if (minMemberApprovals >= memberCount) {
    throw new AppError(
      400,
      "There are not enough other group members to approve this task",
      "INVALID_APPROVAL_THRESHOLD",
    );
  }
}

export async function createTask(groupId: Types.ObjectId, userId: Types.ObjectId, data: Omit<GroupTask, "_id">) {
  const group = await requireOwner(groupId, userId);
  checkApprovalThreshold(group.members.length, data.minMemberApprovals);
  const task = { ...data, _id: new Types.ObjectId() };
  const result = await GroupModel.updateOne(
    { _id: groupId, [`tasks.${MAX_GROUP_TASKS - 1}`]: { $exists: false } },
    { $push: { tasks: task }, $currentDate: { policyUpdatedAt: true } },
  );
  if (!result.matchedCount) throw new AppError(409, "The group has reached its task limit", "GROUP_TASK_LIMIT");
  return task;
}

export async function updateTask(
  groupId: Types.ObjectId,
  userId: Types.ObjectId,
  taskId: Types.ObjectId,
  data: Omit<GroupTask, "_id">,
) {
  const group = await requireOwner(groupId, userId);
  const existing = findTask(group, taskId);
  if (existing.cadence !== data.cadence) {
    throw new AppError(409, "Task cadence is set at creation", "TASK_CADENCE_CONFLICT");
  }
  checkApprovalThreshold(group.members.length, data.minMemberApprovals);
  const task = { ...data, _id: taskId };
  await GroupModel.updateOne(
    { _id: groupId, "tasks._id": taskId },
    { $set: { "tasks.$": task }, $currentDate: { policyUpdatedAt: true } },
  );
  return task;
}

export function findTask(group: Group, taskId: Types.ObjectId) {
  const task = group.tasks.find((entry) => entry._id.equals(taskId));
  if (!task) throw new AppError(404, "Group task not found", "TASK_NOT_FOUND");
  return task;
}

function checkRuleTargets(group: Group, rule: GroupRuleInput) {
  if (rule.type === "location" && rule.config.userIds.some((id) => !group.members.some((m) => m.userId.equals(id)))) {
    throw new AppError(400, "Location rules can only target group members", "INVALID_RULE_TARGET");
  }
}

export async function createRule(groupId: Types.ObjectId, userId: Types.ObjectId, data: GroupRuleInput) {
  const group = await requireOwner(groupId, userId);
  checkRuleTargets(group, data);
  const rule = { ...data, _id: new Types.ObjectId() };
  const result = await GroupModel.updateOne(
    { _id: groupId, [`rules.${MAX_GROUP_RULES - 1}`]: { $exists: false } },
    { $push: { rules: rule }, $currentDate: { policyUpdatedAt: true } },
  );
  if (!result.matchedCount) throw new AppError(409, "The group has reached its rule limit", "GROUP_RULE_LIMIT");
  return rule;
}

export async function updateRule(
  groupId: Types.ObjectId,
  userId: Types.ObjectId,
  ruleId: Types.ObjectId,
  data: GroupRuleInput,
) {
  const group = await requireOwner(groupId, userId);
  checkRuleTargets(group, data);
  const rule = { ...data, _id: ruleId };
  const result = await GroupModel.updateOne(
    { _id: groupId, "rules._id": ruleId },
    { $set: { "rules.$": rule }, $currentDate: { policyUpdatedAt: true } },
  );
  if (!result.matchedCount) throw new AppError(404, "Group rule not found", "RULE_NOT_FOUND");
  return rule;
}

export async function updateBalancePolicy(groupId: Types.ObjectId, userId: Types.ObjectId, policy: BalancePolicy) {
  await requireOwner(groupId, userId);
  await GroupModel.updateOne(
    { _id: groupId },
    { $set: { balancePolicy: policy }, $currentDate: { policyUpdatedAt: true, balancePolicyUpdatedAt: true } },
  );
  return policy;
}
