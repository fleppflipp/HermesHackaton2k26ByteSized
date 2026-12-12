import { mongo } from "mongoose";
import type { Types } from "mongoose";
import { AppError } from "../errors/AppError.js";
import { GroupModel } from "../models/group.model.js";
import { TaskSubmissionModel } from "../models/taskSubmission.model.js";
import type { GroupTask, ProofReviewer, ProofVerdict, TaskProof, TaskSubmission } from "../types/social.js";
import { creditTaskReward } from "./balance.service.js";
import { findTask, requireMembership } from "./group.service.js";
import { claimProofFile, loadReviewMedia } from "./proofFile.service.js";
import { queuePushSafely } from "./push.service.js";

type StoredSubmission = TaskSubmission & { _id: Types.ObjectId };

export function taskOccurrenceKey(task: Pick<GroupTask, "cadence">, at: Date) {
  return task.cadence === "daily" ? at.toISOString().slice(0, 10) : "once";
}

function findSubmission(groupId: Types.ObjectId, submissionId: Types.ObjectId) {
  return TaskSubmissionModel.findOne({ groupId, _id: submissionId }).lean();
}

async function requireSubmission(groupId: Types.ObjectId, submissionId: Types.ObjectId) {
  const submission = await findSubmission(groupId, submissionId);
  if (!submission) throw new AppError(404, "Submission not found", "SUBMISSION_NOT_FOUND");
  return submission;
}

export async function getSubmission(groupId: Types.ObjectId, submissionId: Types.ObjectId, userId: Types.ObjectId) {
  await requireMembership(groupId, userId);
  return requireSubmission(groupId, submissionId);
}

export async function listSubmissions(
  groupId: Types.ObjectId,
  userId: Types.ObjectId,
  { taskId, limit, view }: { taskId?: Types.ObjectId; limit: number; view?: "tasks" },
) {
  await requireMembership(groupId, userId);
  if (view === "tasks") {
    const today = taskOccurrenceKey({ cadence: "daily" }, new Date());
    return TaskSubmissionModel.find({
      groupId,
      ...(taskId && { taskId }),
      $or: [{ userId, occurrenceKey: { $in: ["once", today] } }, { status: "pending" }],
    })
      .sort({ submittedAt: -1 })
      .lean();
  }
  return TaskSubmissionModel.find({ groupId, ...(taskId && { taskId }) })
    .sort({ submittedAt: -1 })
    .limit(limit)
    .lean();
}

function stepVerdict(stepCount: number, minSteps: number): ProofVerdict {
  return stepCount >= minSteps
    ? { status: "approved", confidence: "high", reason: `${stepCount} of ${minSteps} required steps.` }
    : { status: "rejected", confidence: "high", reason: `${stepCount} steps; this task needs ${minSteps}.` };
}

export function createSubmissionService(reviewer?: ProofReviewer) {
  const reviewsInProgress = new Map<string, Promise<StoredSubmission>>();

  async function applyAiReview(submission: StoredSubmission) {
    const { proof, taskSnapshot } = submission;
    let verdict: ProofVerdict | undefined;
    if (proof.type === "step_count") {
      verdict = stepVerdict(proof.stepCount, taskSnapshot.minSteps ?? Number.POSITIVE_INFINITY);
    } else if (reviewer) {
      try {
        verdict = await reviewer(taskSnapshot, await loadReviewMedia(proof));
      } catch {
        return submission;
      }
    }
    if (!verdict) return submission;
    const { status: aiStatus, reason: aiReason, confidence: aiConfidence } = verdict;
    const approved = aiStatus === "approved" && taskSnapshot.minMemberApprovals === 0;
    const status = approved ? "approved" : aiStatus === "rejected" ? "rejected" : "pending";
    const updated = await TaskSubmissionModel.findOneAndUpdate(
      { _id: submission._id, attempt: submission.attempt, aiStatus: "pending" },
      { $set: { aiStatus, aiReason, aiConfidence, status, ...(approved && { completedAt: new Date() }) } },
      { returnDocument: "after" },
    ).lean();
    if (updated?.status === "approved") {
      const group = await GroupModel.findById(submission.groupId).select("balancePolicy").lean();
      await creditTaskReward(
        { _id: submission.groupId, balancePolicy: group?.balancePolicy },
        submission.userId,
        submission._id,
        updated.taskSnapshot.rewardMinutes,
      );
      await queuePushSafely(submission.groupId, [submission.userId], "task_approved", submission._id.toString(), {
        submissionId: submission._id,
        attempt: submission.attempt,
      });
    } else if (updated?.status === "rejected") {
      await queuePushSafely(
        submission.groupId,
        [submission.userId],
        "proof_rejected",
        `${submission._id.toString()}:${submission.attempt}`,
        { submissionId: submission._id, attempt: submission.attempt },
      );
    } else if (updated?.aiStatus === "approved" && updated.status === "pending") {
      const group = await GroupModel.findById(submission.groupId).select("members").lean();
      const recipients =
        group?.members.map((member) => member.userId).filter((id) => !id.equals(submission.userId)) ?? [];
      await queuePushSafely(
        submission.groupId,
        recipients,
        "proof_review",
        `${submission._id.toString()}:${submission.attempt}`,
        { submissionId: submission._id, attempt: submission.attempt },
      );
    }
    return updated ?? requireSubmission(submission.groupId, submission._id);
  }

  async function reviewPendingSubmission(submission: StoredSubmission) {
    if (submission.aiStatus !== "pending") return submission;
    const key = `${submission._id.toString()}:${submission.attempt}`;
    const existing = reviewsInProgress.get(key);
    if (existing) return existing;
    const review = applyAiReview(submission).finally(() => reviewsInProgress.delete(key));
    reviewsInProgress.set(key, review);
    return review;
  }

  async function submitTask(groupId: Types.ObjectId, taskId: Types.ObjectId, userId: Types.ObjectId, proof: TaskProof) {
    const { group } = await requireMembership(groupId, userId);
    const task = findTask(group, taskId);
    if (!task.enabled) throw new AppError(409, "Task is disabled", "TASK_DISABLED");
    if (proof.type === "step_count" && task.minSteps === undefined) {
      throw new AppError(409, "This task has no step target", "STEP_TARGET_MISSING");
    }
    const submittedAt = new Date();
    const occurrence = { groupId, taskId, userId, occurrenceKey: taskOccurrenceKey(task, submittedAt) };
    const { title, description, rewardMinutes, minMemberApprovals, minSteps } = task;
    const pending = {
      proof,
      submittedAt,
      taskSnapshot: { title, description, rewardMinutes, minMemberApprovals, minSteps },
      aiStatus: "pending",
      status: "pending",
      approvedByUserIds: [],
    } satisfies Partial<TaskSubmission>;

    const existing = await TaskSubmissionModel.findOne(occurrence).lean();
    if (existing?.status === "rejected") {
      if (proof.type !== "step_count") await claimProofFile(groupId, userId, proof);
      const retried = await TaskSubmissionModel.findOneAndUpdate(
        { _id: existing._id, status: "rejected", attempt: existing.attempt },
        { $set: pending, $unset: { aiReason: "", aiConfidence: "" }, $inc: { attempt: 1 } },
        { returnDocument: "after" },
      ).lean();
      return reviewPendingSubmission(retried ?? (await requireSubmission(groupId, existing._id)));
    }
    if (existing) return reviewPendingSubmission(existing);

    if (proof.type !== "step_count") await claimProofFile(groupId, userId, proof);
    try {
      const created = await TaskSubmissionModel.create({ ...occurrence, ...pending, attempt: 1 });
      return await reviewPendingSubmission(created.toObject());
    } catch (error) {
      if (!(error instanceof mongo.MongoServerError) || error.code !== 11000) throw error;
      const concurrent = await TaskSubmissionModel.findOne(occurrence).lean();
      if (!concurrent) throw error;
      return reviewPendingSubmission(concurrent);
    }
  }

  async function retryAiReview(groupId: Types.ObjectId, submissionId: Types.ObjectId, userId: Types.ObjectId) {
    const { member } = await requireMembership(groupId, userId);
    const submission = await requireSubmission(groupId, submissionId);
    if (!submission.userId.equals(userId) && member.role !== "owner") {
      throw new AppError(403, "The submitter or group owner can retry AI review", "REVIEW_NOT_ALLOWED");
    }
    if (submission.aiStatus === "pending" && submission.proof.type !== "step_count" && !reviewer) {
      throw new AppError(503, "AI proof review is not configured on the server.", "AI_REVIEW_DISABLED");
    }
    const reviewed = await reviewPendingSubmission(submission);
    if (reviewed.aiStatus === "pending") {
      throw new AppError(503, "AI proof review did not return a result. Please try again.", "AI_REVIEW_UNAVAILABLE");
    }
    return reviewed;
  }

  return { submitTask, retryAiReview };
}

export async function approveSubmission(
  groupId: Types.ObjectId,
  submissionId: Types.ObjectId,
  userId: Types.ObjectId,
  attempt: number,
) {
  await requireMembership(groupId, userId);
  const submission = await requireSubmission(groupId, submissionId);
  if (submission.userId.equals(userId)) {
    throw new AppError(403, "A submitter cannot approve their own proof", "SELF_APPROVAL_NOT_ALLOWED");
  }
  if (submission.attempt !== attempt || submission.aiStatus !== "approved") {
    throw new AppError(409, "This proof attempt is not ready for member approval", "APPROVAL_NOT_AVAILABLE");
  }
  if (submission.status === "approved") return submission;

  const enoughApprovals = { $gte: [{ $size: "$approvedByUserIds" }, "$taskSnapshot.minMemberApprovals"] };
  const updated = await TaskSubmissionModel.findOneAndUpdate(
    { _id: submissionId, attempt, status: "pending", aiStatus: "approved" },
    [
      { $set: { approvedByUserIds: { $setUnion: ["$approvedByUserIds", [userId]] } } },
      {
        $set: {
          status: { $cond: [enoughApprovals, "approved", "pending"] },
          completedAt: { $cond: [enoughApprovals, "$$NOW", "$$REMOVE"] },
        },
      },
    ],
    { returnDocument: "after", updatePipeline: true },
  ).lean();
  if (updated?.status === "approved") {
    const group = await GroupModel.findById(groupId).select("balancePolicy").lean();
    await creditTaskReward(
      { _id: groupId, balancePolicy: group?.balancePolicy },
      submission.userId,
      submission._id,
      updated.taskSnapshot.rewardMinutes,
    );
    await queuePushSafely(groupId, [submission.userId], "task_approved", submission._id.toString(), {
      submissionId: submission._id,
      attempt: submission.attempt,
    });
  }
  return updated ?? requireSubmission(groupId, submissionId);
}

const DAY_MS = 24 * 60 * 60 * 1000;

export async function getUserStreak(userId: Types.ObjectId, now = new Date()) {
  const completed = await TaskSubmissionModel.aggregate<{ _id: string }>([
    { $match: { userId, status: "approved", completedAt: { $exists: true } } },
    { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$completedAt" } } } },
  ]);
  const days = new Set(completed.map((day) => day._id));
  const dayKey = (offset: number) => taskOccurrenceKey({ cadence: "daily" }, new Date(now.getTime() - offset * DAY_MS));
  const completedToday = days.has(dayKey(0));
  let streakDays = 0;
  for (let offset = completedToday ? 0 : 1; days.has(dayKey(offset)); offset++) streakDays++;
  return { streakDays, completedToday };
}
