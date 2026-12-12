import { model, Schema } from "mongoose";
import { mediaProofTypes } from "../types/social.js";
import type { TaskProof, TaskSubmission } from "../types/social.js";

const proofSchema = new Schema<TaskProof>(
  {
    type: { type: String, enum: ["step_count", ...mediaProofTypes], required: true },
    stepCount: Number,
    fileId: String,
  },
  { _id: false },
);

const taskSnapshotSchema = new Schema<TaskSubmission["taskSnapshot"]>(
  {
    title: { type: String, required: true },
    description: { type: String, required: true },
    rewardMinutes: { type: Number, required: true },
    minMemberApprovals: { type: Number, required: true },
    minSteps: Number,
  },
  { _id: false },
);

const reviewStatuses = ["pending", "approved", "rejected"];

const taskSubmissionSchema = new Schema<TaskSubmission>({
  groupId: { type: Schema.Types.ObjectId, required: true },
  taskId: { type: Schema.Types.ObjectId, required: true },
  userId: { type: Schema.Types.ObjectId, required: true },
  occurrenceKey: { type: String, required: true },
  proof: { type: proofSchema, required: true },
  taskSnapshot: { type: taskSnapshotSchema, required: true },
  aiStatus: { type: String, enum: reviewStatuses, required: true },
  aiReason: String,
  aiConfidence: { type: String, enum: ["low", "medium", "high"] },
  approvedByUserIds: { type: [Schema.Types.ObjectId], required: true },
  status: { type: String, enum: reviewStatuses, required: true },
  attempt: { type: Number, required: true },
  submittedAt: { type: Date, required: true },
  completedAt: Date,
});

taskSubmissionSchema.index({ groupId: 1, taskId: 1, userId: 1, occurrenceKey: 1 }, { unique: true });
taskSubmissionSchema.index({ groupId: 1, submittedAt: -1 });
taskSubmissionSchema.index({ groupId: 1, status: 1, completedAt: 1 });
taskSubmissionSchema.index({ userId: 1, status: 1, completedAt: 1 });

export const TaskSubmissionModel = model("TaskSubmission", taskSubmissionSchema, "taskSubmissions");
