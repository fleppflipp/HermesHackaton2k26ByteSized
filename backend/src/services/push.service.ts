import { mongo } from "mongoose";
import { pino } from "pino";
import type { Types } from "mongoose";
import { GroupModel } from "../models/group.model.js";
import { PushJobModel, PushTokenModel } from "../models/push.model.js";
import { ScreenTimeBalanceModel } from "../models/screenTimeBalance.model.js";
import { TaskSubmissionModel } from "../models/taskSubmission.model.js";
import { SessionModel } from "../models/session.model.js";
import type { AuthIdentity } from "../types/auth.js";
const logger = pino();

export async function savePushToken(token: string, { userId, sessionId }: AuthIdentity) {
  await PushTokenModel.findOneAndUpdate({ token }, { $set: { userId, sessionId } }, { upsert: true });
}

export async function queuePush(
  groupId: Types.ObjectId,
  userIds: Types.ObjectId[],
  type: "task_approved" | "proof_review" | "proof_rejected" | "balance_depleted",
  eventKey: string,
  details?: { submissionId?: Types.ObjectId; attempt?: number },
) {
  const tokens = await PushTokenModel.find({ userId: { $in: userIds } }).lean();
  await Promise.all(
    tokens.map(async (token) => {
      try {
        await PushJobModel.create({
          key: `${type}:${eventKey}:${token._id.toString()}`,
          tokenId: token._id,
          userId: token.userId,
          groupId,
          type,
          ...details,
          nextAt: new Date(),
        });
      } catch (error) {
        if (!(error instanceof mongo.MongoServerError) || error.code !== 11000) throw error;
      }
    }),
  );
}

export async function queuePushSafely(
  groupId: Types.ObjectId,
  userIds: Types.ObjectId[],
  type: "task_approved" | "proof_review" | "proof_rejected" | "balance_depleted",
  eventKey: string,
  details?: { submissionId?: Types.ObjectId; attempt?: number },
) {
  try {
    await queuePush(groupId, userIds, type, eventKey, details);
  } catch {
    logger.warn("Could not enqueue push notification");
  }
}

type ExpoResult = { status?: string; id?: string; details?: { error?: string } };
class PermanentPushError extends Error {}
async function post(path: string, body: unknown) {
  const response = await fetch(`https://exp.host/--/api/v2/push/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    if (response.status < 500 && response.status !== 429) throw new PermanentPushError();
    throw new Error("Push service unavailable");
  }
  return (await response.json()) as { data?: ExpoResult | Record<string, ExpoResult> };
}

export async function processOne() {
  const now = new Date();
  const job = await PushJobModel.findOneAndUpdate(
    {
      state: { $in: ["pending", "receipt"] },
      nextAt: { $lte: now },
      leaseUntil: { $lte: now },
      expiresAt: { $gt: now },
    },
    { $set: { leaseUntil: new Date(Date.now() + 30000) }, $inc: { attempts: 1 } },
    { returnDocument: "after" },
  ).lean();
  if (!job) return false;
  let retryDelivery = false;
  try {
    const token = await PushTokenModel.findOne({ _id: job.tokenId, userId: job.userId }).lean();
    const session =
      token && (await SessionModel.exists({ _id: token.sessionId, userId: job.userId, expiresAt: { $gt: now } }));
    const membership = await GroupModel.findOne({ _id: job.groupId, "members.userId": job.userId })
      .select("soloOwnerId balancePolicy")
      .lean();
    if (!token || !session || !membership) {
      await PushJobModel.updateOne({ _id: job._id }, { $set: { state: "done" } });
      return true;
    }
    let result: ExpoResult | undefined;
    if (job.state === "receipt" && job.ticketId) {
      const response = await post("getReceipts", { ids: [job.ticketId] });
      result = (response.data as Record<string, ExpoResult> | undefined)?.[job.ticketId];
      if (!result) throw new Error("Receipt unavailable");
    } else {
      let title = "";
      let body = "";
      let submissionRouteId: string | undefined;
      if (job.type === "group_usage") {
        await PushJobModel.updateOne({ _id: job._id }, { $set: { state: "done" } });
        return true;
      }
      if (job.type === "balance_depleted") {
        const balance = await ScreenTimeBalanceModel.findOne({ groupId: job.groupId, userId: job.userId }).lean();
        if (!membership.balancePolicy?.enabled || !balance || balance.balanceSeconds > 0) {
          await PushJobModel.updateOne({ _id: job._id }, { $set: { state: "done" } });
          return true;
        }
        title = "Screen time used up";
        body =
          membership.balancePolicy.effect === "block"
            ? "You\u2019re out of screen time. Restricted apps will be blocked the next time you open them."
            : "You\u2019re out of screen time. Open Balance to see your usage and earn more time.";
      } else {
        const legacyId =
          job.type === "task_approved" && !job.submissionId
            ? /^task_approved:([a-f0-9]{24}):[a-f0-9]{24}$/i.exec(job.key)?.[1]
            : undefined;
        const submissionId = job.submissionId ?? legacyId;
        submissionRouteId = submissionId?.toString();
        const submission =
          submissionId && (await TaskSubmissionModel.findOne({ _id: submissionId, groupId: job.groupId }).lean());
        const valid =
          submission &&
          (job.attempt === undefined || submission.attempt === job.attempt) &&
          (job.type === "proof_review"
            ? submission.status === "pending" &&
              submission.aiStatus === "approved" &&
              !submission.userId.equals(job.userId) &&
              !submission.approvedByUserIds.some((id) => id.equals(job.userId)) &&
              submission.approvedByUserIds.length < submission.taskSnapshot.minMemberApprovals
            : submission.userId.equals(job.userId) &&
              submission.status === (job.type === "task_approved" ? "approved" : "rejected"));
        if (!valid || !submission) {
          await PushJobModel.updateOne({ _id: job._id }, { $set: { state: "done" } });
          return true;
        }
        const minutes = submission.taskSnapshot.rewardMinutes;
        if (job.type === "proof_review") {
          title = "Proof ready for review";
          body = "A group task needs your review.";
        } else if (job.type === "proof_rejected") {
          title = "Proof needs another try";
          body = "Your proof was not accepted. Open Tasks to see why.";
        } else if (minutes > 0) {
          title = "Screen time earned";
          body = `Your task was approved. You earned ${minutes} ${minutes === 1 ? "minute" : "minutes"} of screen time.`;
        } else {
          title = "Task approved";
          body = "Your task was approved.";
        }
      }
      const response = await post("send", {
        to: token.token,
        title,
        body,
        data: {
          type: job.type,
          groupId: membership.soloOwnerId ? "solo" : job.groupId.toString(),
          ...(submissionRouteId && { submissionId: submissionRouteId }),
        },
        channelId: "tasks",
      });
      result = response.data;
      if (!result) throw new Error("Push ticket unavailable");
      if (result.status === "ok" && result.id) {
        await PushJobModel.updateOne(
          { _id: job._id },
          {
            $set: {
              state: "receipt",
              ticketId: result.id,
              nextAt: new Date(Date.now() + 15 * 60000),
              leaseUntil: new Date(0),
            },
          },
        );
        return true;
      }
    }
    if (result.details?.error === "MessageRateExceeded") {
      retryDelivery = true;
      throw new Error("Push rate limited");
    }
    if (result.details?.error === "InvalidCredentials" || result.details?.error === "MismatchSenderId") {
      logger.warn({ code: result.details.error }, "Push provider rejected credentials");
    }
    if (result.details?.error === "DeviceNotRegistered")
      await PushTokenModel.deleteOne({ _id: token._id, token: token.token, sessionId: token.sessionId });
    await PushJobModel.updateOne({ _id: job._id }, { $set: { state: "done" } });
  } catch (error) {
    logger.warn(
      error instanceof PermanentPushError ? "Push provider rejected request" : "Push delivery or receipt failed",
    );
    if (error instanceof PermanentPushError || job.attempts >= 12 || job.expiresAt <= now) {
      await PushJobModel.updateOne({ _id: job._id }, { $set: { state: "done" } });
    } else {
      await PushJobModel.updateOne(
        { _id: job._id },
        {
          $set: {
            state: retryDelivery ? "pending" : job.state,
            nextAt: new Date(Date.now() + Math.min(60 * 60000, 30000 * 2 ** Math.min(job.attempts, 7))),
            leaseUntil: new Date(0),
          },
          ...(retryDelivery && { $unset: { ticketId: 1 } }),
        },
      );
    }
  }
  return true;
}

export function startPushWorker() {
  let busy = false;
  const timer = setInterval(() => {
    if (busy) return;
    busy = true;
    void processOne()
      .catch(() => logger.warn("Push worker failed"))
      .finally(() => {
        busy = false;
      });
  }, 1000);
  timer.unref();
  return () => clearInterval(timer);
}
