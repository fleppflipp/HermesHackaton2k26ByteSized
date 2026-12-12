import type { Types } from "mongoose";
import { PRESENCE_LIFETIME_MS } from "../config/social.config.js";
import { TaskSubmissionModel } from "../models/taskSubmission.model.js";
import type { AppPolicy, GroupRule, GroupTask, Position, RuleEffect } from "../types/social.js";
import { ensureMemberBalance, formatBalance } from "./balance.service.js";
import { requireMembership } from "./group.service.js";
import { taskOccurrenceKey } from "./submission.service.js";

interface RuleDecision {
  source: "location" | "togetherness" | "pending_task" | "balance";
  sourceId: Types.ObjectId;
  appId: string;
  effect: RuleEffect;
}

type LocationRule = Extract<GroupRule, { type: "location" }>;

const earthRadiusMeters = 6_371_000;
const radians = Math.PI / 180;

function distanceMeters(first: Position, second: Position) {
  const latitude = (second.latitude - first.latitude) * radians;
  const longitude = (second.longitude - first.longitude) * radians;
  const a =
    Math.sin(latitude / 2) ** 2 +
    Math.cos(first.latitude * radians) * Math.cos(second.latitude * radians) * Math.sin(longitude / 2) ** 2;
  return 2 * earthRadiusMeters * Math.asin(Math.sqrt(Math.min(1, a)));
}

export function matchingLocationRules(rules: GroupRule[], userId: Types.ObjectId, position?: Position): LocationRule[] {
  if (!position) return [];
  return rules.filter(
    (rule): rule is LocationRule =>
      rule.enabled &&
      rule.type === "location" &&
      rule.config.userIds.some((target) => target.equals(userId)) &&
      (rule.config.bounds
        ? position.latitude >= rule.config.bounds.southWest.latitude &&
          position.latitude <= rule.config.bounds.northEast.latitude &&
          position.longitude >= rule.config.bounds.southWest.longitude &&
          position.longitude <= rule.config.bounds.northEast.longitude
        : distanceMeters(position, rule.config.position) <= rule.config.radiusMeters),
  );
}

export async function pendingTasksAt(groupId: Types.ObjectId, userId: Types.ObjectId, tasks: GroupTask[], at: Date) {
  const candidates = tasks.filter(
    (task): task is GroupTask & { pendingAppPolicy: AppPolicy } => task.enabled && task.pendingAppPolicy !== undefined,
  );
  if (!candidates.length) return [];
  const completed = await TaskSubmissionModel.find({
    groupId,
    userId,
    status: "approved",
    completedAt: { $lte: at },
    $or: candidates.map((task) => ({ taskId: task._id, occurrenceKey: taskOccurrenceKey(task, at) })),
  })
    .select("taskId")
    .lean();
  const completedTaskIds = new Set(completed.map(({ taskId }) => taskId.toString()));
  return candidates.filter((task) => !completedTaskIds.has(task._id.toString()));
}

interface Presence {
  position: Position;
  expiresAt: number;
  timeout: NodeJS.Timeout;
}

export function createRuleEvaluator() {
  const groupPresence = new Map<string, Map<string, Presence>>();

  function recordPosition(groupId: string, userId: string, position: Position) {
    const members = groupPresence.get(groupId) ?? new Map<string, Presence>();
    groupPresence.set(groupId, members);
    clearTimeout(members.get(userId)?.timeout);
    const timeout = setTimeout(() => {
      members.delete(userId);
      if (!members.size) groupPresence.delete(groupId);
    }, PRESENCE_LIFETIME_MS).unref();
    members.set(userId, { position, expiresAt: Date.now() + PRESENCE_LIFETIME_MS, timeout });
    return members;
  }

  return async function evaluateRules(groupId: Types.ObjectId, userId: Types.ObjectId, position?: Position) {
    const { group } = await requireMembership(groupId, userId);
    const now = new Date();
    const decisions: RuleDecision[] = matchingLocationRules(group.rules, userId, position).flatMap((rule) =>
      rule.appIds.map((appId) => ({ appId, effect: rule.effect, source: "location", sourceId: rule._id })),
    );

    if (position) {
      const samples = recordPosition(groupId.toString(), userId.toString(), position);
      const activePositions = group.members
        .map((member) => samples.get(member.userId.toString()))
        .filter((sample) => sample && sample.expiresAt > now.getTime());
      for (const rule of group.rules) {
        if (!rule.enabled || rule.type !== "togetherness") continue;
        const nearbyCount = activePositions.filter(
          (sample) => sample && distanceMeters(position, sample.position) <= rule.config.radiusMeters,
        ).length;
        if (nearbyCount >= rule.config.minMembers) {
          for (const appId of rule.appIds) {
            decisions.push({ appId, effect: "block", source: "togetherness", sourceId: rule._id });
          }
        }
      }
    }

    for (const { _id, pendingAppPolicy } of await pendingTasksAt(groupId, userId, group.tasks, now)) {
      for (const appId of pendingAppPolicy.appIds) {
        decisions.push({ appId, effect: pendingAppPolicy.effect, source: "pending_task", sourceId: _id });
      }
    }

    let balance: ReturnType<typeof formatBalance> | null = null;
    if (group.balancePolicy?.enabled) {
      const memberBalance = await ensureMemberBalance(groupId, userId, group.balancePolicy.startingBalanceMinutes);
      balance = formatBalance(memberBalance);
      if (balance.balanceSeconds <= 0) {
        for (const appId of group.balancePolicy.appIds) {
          decisions.push({ appId, effect: group.balancePolicy.effect, source: "balance", sourceId: group._id });
        }
      }
    }

    return {
      decisions,
      blockedAppIds: [...new Set(decisions.filter((rule) => rule.effect === "block").map((r) => r.appId))],
      balance,
    };
  };
}
