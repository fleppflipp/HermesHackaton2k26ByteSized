import { mongo } from "mongoose";
import type { Types } from "mongoose";
import { AppError } from "../errors/AppError.js";
import { AppUsageEventModel } from "../models/appUsageEvent.model.js";
import { TaskSubmissionModel } from "../models/taskSubmission.model.js";
import type { Position } from "../types/social.js";
import { debitAppUsage, getGroupBalances } from "./balance.service.js";
import { requireMembership } from "./group.service.js";
import { matchingLocationRules, pendingTasksAt } from "./rule.service.js";

interface UsageInput {
  eventId: string;
  appId: string;
  startedAt: Date;
  durationSeconds: number;
  position?: Position;
}

interface StatsWindow {
  from?: Date;
  to?: Date;
}

export async function recordAppUsage(groupId: Types.ObjectId, userId: Types.ObjectId, input: UsageInput) {
  const { group, member } = await requireMembership(groupId, userId);
  const { eventId, appId, startedAt, durationSeconds, position } = input;
  const key = { groupId, userId, eventId };
  const existing = await AppUsageEventModel.findOne(key).lean();
  if (existing) return existing;

  if (startedAt < member.joinedAt) {
    throw new AppError(400, "Usage must start after joining the group", "INVALID_USAGE_TIME");
  }
  if (startedAt.getTime() > Date.now() + 60_000) {
    throw new AppError(400, "Usage cannot start in the future", "INVALID_USAGE_TIME");
  }

  const policyEvaluated = !group.policyUpdatedAt || startedAt >= group.policyUpdatedAt;
  const locationLogRuleIds = policyEvaluated
    ? matchingLocationRules(group.rules, userId, position)
        .filter((rule) => rule.effect === "log" && rule.appIds.includes(appId))
        .map((rule) => rule._id)
    : [];
  const pendingTaskLogIds = policyEvaluated
    ? (await pendingTasksAt(groupId, userId, group.tasks, startedAt))
        .filter((task) => task.pendingAppPolicy.effect === "log" && task.pendingAppPolicy.appIds.includes(appId))
        .map((task) => task._id)
    : [];
  // Only balance policy edits gate debits; task and rule edits must not void earlier usage.
  const balanceDebitEligible =
    (!group.balancePolicyUpdatedAt || startedAt >= group.balancePolicyUpdatedAt) &&
    Boolean(group.balancePolicy?.enabled && group.balancePolicy.appIds.includes(appId));
  // Debit before saving the event: the ledger makes the debit idempotent, so a retry after a
  // failed save debits once, while a saved event always has its debit applied.
  let balancePolicyLogged = false;
  if (balanceDebitEligible) {
    const balance = await debitAppUsage(group, userId, eventId, appId, durationSeconds);
    balancePolicyLogged = group.balancePolicy?.effect === "log" && (balance?.balanceSeconds ?? 0) <= 0;
  }
  try {
    const event = await AppUsageEventModel.create({
      ...key,
      appId,
      startedAt,
      durationSeconds,
      policyEvaluated,
      locationLogRuleIds,
      pendingTaskLogIds,
      balancePolicyLogged,
    });
    return event.toObject();
  } catch (error) {
    if (!(error instanceof mongo.MongoServerError) || error.code !== 11000) throw error;
    const concurrent = await AppUsageEventModel.findOne(key).lean();
    if (!concurrent) throw error;
    return concurrent;
  }
}

function dateMatch(field: string, { from, to }: StatsWindow) {
  if (!from && !to) return {};
  return { [field]: { ...(from && { $gte: from }), ...(to && { $lt: to }) } };
}

function summarizeLogs(usageMatch: { groupId: Types.ObjectId }, field: "locationLogRuleIds" | "pendingTaskLogIds") {
  const path = `$${field}`;
  return AppUsageEventModel.aggregate<{
    _id: { userId: Types.ObjectId; appId: string; sourceId: Types.ObjectId };
    durationSeconds: number;
  }>([
    { $match: usageMatch },
    { $unwind: path },
    {
      $group: {
        _id: { userId: "$userId", appId: "$appId", sourceId: path },
        durationSeconds: { $sum: "$durationSeconds" },
      },
    },
    { $sort: { durationSeconds: -1, "_id.appId": 1, "_id.userId": 1, "_id.sourceId": 1 } },
  ]);
}

export async function getGroupStats(groupId: Types.ObjectId, userId: Types.ObjectId, window: StatsWindow) {
  const { group } = await requireMembership(groupId, userId);
  const usageMatch = { groupId, ...dateMatch("startedAt", window) };
  const [usage, completions, locationLogs, pendingTaskLogs, balances, balanceExceededLogs] = await Promise.all([
    AppUsageEventModel.aggregate<{ _id: { userId: Types.ObjectId; appId: string }; durationSeconds: number }>([
      { $match: usageMatch },
      { $group: { _id: { userId: "$userId", appId: "$appId" }, durationSeconds: { $sum: "$durationSeconds" } } },
      { $sort: { durationSeconds: -1, "_id.appId": 1 } },
    ]),
    TaskSubmissionModel.aggregate<{ _id: Types.ObjectId; tasksCompleted: number; earnedMinutes: number }>([
      { $match: { groupId, status: "approved", ...dateMatch("completedAt", window) } },
      {
        $group: { _id: "$userId", tasksCompleted: { $sum: 1 }, earnedMinutes: { $sum: "$taskSnapshot.rewardMinutes" } },
      },
    ]),
    summarizeLogs(usageMatch, "locationLogRuleIds"),
    summarizeLogs(usageMatch, "pendingTaskLogIds"),
    getGroupBalances(groupId),
    AppUsageEventModel.aggregate<{ _id: { userId: Types.ObjectId; appId: string }; durationSeconds: number }>([
      { $match: { ...usageMatch, balancePolicyLogged: true } },
      { $group: { _id: { userId: "$userId", appId: "$appId" }, durationSeconds: { $sum: "$durationSeconds" } } },
      { $sort: { durationSeconds: -1, "_id.appId": 1, "_id.userId": 1 } },
    ]),
  ]);
  const completionByUser = new Map(completions.map((entry) => [entry._id.toString(), entry]));
  const balanceByUser = new Map(balances.map((entry) => [entry.userId.toString(), entry]));
  const defaultBalanceSeconds = (group.balancePolicy?.startingBalanceMinutes ?? 0) * 60;
  const ruleNames = new Map(group.rules.map((rule) => [rule._id.toString(), rule.name]));
  const taskTitles = new Map(group.tasks.map((task) => [task._id.toString(), task.title]));
  return {
    members: group.members.map(({ userId: memberId }) => {
      const apps = usage
        .filter((entry) => entry._id.userId.equals(memberId))
        .map((entry) => ({ appId: entry._id.appId, durationSeconds: entry.durationSeconds }));
      const completion = completionByUser.get(memberId.toString());
      const balance = balanceByUser.get(memberId.toString());
      return {
        userId: memberId,
        screenTimeSeconds: apps.reduce((total, app) => total + app.durationSeconds, 0),
        apps,
        tasksCompleted: completion?.tasksCompleted ?? 0,
        earnedMinutes: completion?.earnedMinutes ?? 0,
        balanceSeconds: balance?.balanceSeconds ?? defaultBalanceSeconds,
        spentSeconds: balance?.spentSeconds ?? 0,
      };
    }),
    wallOfShame: locationLogs.map(({ _id: { userId, appId, sourceId }, durationSeconds }) => ({
      userId,
      appId,
      ruleId: sourceId,
      ruleName: ruleNames.get(sourceId.toString()),
      durationSeconds,
    })),
    pendingTaskUsage: pendingTaskLogs.map(({ _id: { userId, appId, sourceId }, durationSeconds }) => ({
      userId,
      appId,
      taskId: sourceId,
      taskTitle: taskTitles.get(sourceId.toString()),
      durationSeconds,
    })),
    balanceExceededUsage: balanceExceededLogs.map(({ _id: { userId, appId }, durationSeconds }) => ({
      userId,
      appId,
      durationSeconds,
    })),
  };
}
