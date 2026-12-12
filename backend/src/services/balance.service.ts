import { mongo } from "mongoose";
import type { Types } from "mongoose";
import { ScreenTimeBalanceModel } from "../models/screenTimeBalance.model.js";
import { ScreenTimeTransactionModel } from "../models/screenTimeTransaction.model.js";
import type { BalanceTransactionType, Group, ScreenTimeBalance } from "../types/social.js";
import { queuePushSafely } from "./push.service.js";
import { requireMembership } from "./group.service.js";

type StoredGroup = Group & { _id: Types.ObjectId };

interface TransactionInput {
  groupId: Types.ObjectId;
  userId: Types.ObjectId;
  type: BalanceTransactionType;
  sourceId: string;
  deltaSeconds: number;
  appId?: string;
}

export function formatBalance(
  balance?: Pick<ScreenTimeBalance, "balanceSeconds" | "earnedSeconds" | "spentSeconds" | "updatedAt"> | null,
) {
  return {
    balanceSeconds: balance?.balanceSeconds ?? 0,
    earnedSeconds: balance?.earnedSeconds ?? 0,
    spentSeconds: balance?.spentSeconds ?? 0,
    updatedAt: balance?.updatedAt ?? null,
  };
}

async function applyTransaction({ groupId, userId, type, sourceId, deltaSeconds, appId }: TransactionInput) {
  try {
    await ScreenTimeTransactionModel.create({
      groupId,
      userId,
      type,
      sourceId,
      deltaSeconds,
      ...(appId && { appId }),
    });
  } catch (error) {
    if (!(error instanceof mongo.MongoServerError) || error.code !== 11000) throw error;
    const existing = await ScreenTimeBalanceModel.findOne({ groupId, userId }).lean();
    return { applied: false, balance: existing };
  }

  const balance = await ScreenTimeBalanceModel.findOneAndUpdate(
    { groupId, userId },
    {
      $inc: {
        balanceSeconds: deltaSeconds,
        ...(deltaSeconds >= 0 ? { earnedSeconds: deltaSeconds } : { spentSeconds: -deltaSeconds }),
      },
    },
    { upsert: true, returnDocument: "after" },
  ).lean();

  return { applied: true, balance, previousBalance: balance && balance.balanceSeconds - deltaSeconds };
}

export async function ensureMemberBalance(groupId: Types.ObjectId, userId: Types.ObjectId, startingBalanceMinutes = 0) {
  const existing = await ScreenTimeBalanceModel.findOne({ groupId, userId }).lean();
  if (existing) return existing;

  if (startingBalanceMinutes > 0) {
    const { balance } = await applyTransaction({
      groupId,
      userId,
      type: "initial_grant",
      sourceId: "initial",
      deltaSeconds: startingBalanceMinutes * 60,
    });
    if (balance) return balance;
  }

  try {
    const created = await ScreenTimeBalanceModel.findOneAndUpdate(
      { groupId, userId },
      { $setOnInsert: { balanceSeconds: 0, earnedSeconds: 0, spentSeconds: 0 } },
      { upsert: true, returnDocument: "after" },
    ).lean();
    return created;
  } catch (error) {
    if (!(error instanceof mongo.MongoServerError) || error.code !== 11000) throw error;
    return ScreenTimeBalanceModel.findOne({ groupId, userId }).lean();
  }
}

export async function creditTaskReward(
  group: Pick<StoredGroup, "_id" | "balancePolicy">,
  userId: Types.ObjectId,
  submissionId: Types.ObjectId,
  rewardMinutes: number,
) {
  const initial = await ensureMemberBalance(group._id, userId, group.balancePolicy?.startingBalanceMinutes ?? 0);
  if (rewardMinutes <= 0) return initial;

  const { balance } = await applyTransaction({
    groupId: group._id,
    userId,
    type: "task_reward",
    sourceId: submissionId.toString(),
    deltaSeconds: rewardMinutes * 60,
  });
  return balance;
}

export async function debitAppUsage(
  group: Pick<StoredGroup, "_id" | "balancePolicy">,
  userId: Types.ObjectId,
  eventId: string,
  appId: string,
  durationSeconds: number,
) {
  await ensureMemberBalance(group._id, userId, group.balancePolicy?.startingBalanceMinutes ?? 0);
  const { balance, applied, previousBalance } = await applyTransaction({
    groupId: group._id,
    userId,
    type: "app_usage",
    sourceId: eventId,
    deltaSeconds: -durationSeconds,
    appId,
  });
  if (applied && previousBalance != null && previousBalance > 0 && balance && balance.balanceSeconds <= 0) {
    await queuePushSafely(
      group._id,
      [userId],
      "balance_depleted",
      `${group._id.toString()}:${userId.toString()}:${eventId}`,
    );
  }
  return balance;
}

export async function getMemberBalance(groupId: Types.ObjectId, userId: Types.ObjectId) {
  const { group } = await requireMembership(groupId, userId);
  const balance = await ensureMemberBalance(groupId, userId, group.balancePolicy?.startingBalanceMinutes ?? 0);
  return {
    ...formatBalance(balance),
    policy: group.balancePolicy ?? null,
  };
}

export async function listBalanceTransactions(groupId: Types.ObjectId, userId: Types.ObjectId, limit: number) {
  await requireMembership(groupId, userId);
  return ScreenTimeTransactionModel.find({ groupId, userId }).sort({ createdAt: -1 }).limit(limit).lean();
}

export function getGroupBalances(groupId: Types.ObjectId) {
  return ScreenTimeBalanceModel.find({ groupId }).lean();
}
