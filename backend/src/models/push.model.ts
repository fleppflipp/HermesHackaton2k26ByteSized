import { model, Schema } from "mongoose";

const tokenSchema = new Schema({
  token: { type: String, required: true, unique: true },
  userId: { type: Schema.Types.ObjectId, required: true },
  sessionId: { type: Schema.Types.ObjectId, required: true },
});
tokenSchema.index({ userId: 1 });
export const PushTokenModel = model("PushToken", tokenSchema);

const jobSchema = new Schema({
  key: { type: String, required: true, unique: true },
  tokenId: { type: Schema.Types.ObjectId, required: true },
  userId: { type: Schema.Types.ObjectId, required: true },
  groupId: { type: Schema.Types.ObjectId, required: true },
  type: {
    type: String,
    enum: ["task_approved", "group_usage", "proof_review", "proof_rejected", "balance_depleted"],
    required: true,
  },
  submissionId: Schema.Types.ObjectId,
  attempt: Number,
  state: { type: String, enum: ["pending", "receipt", "done"], default: "pending" },
  nextAt: { type: Date, required: true },
  leaseUntil: { type: Date, default: () => new Date(0) },
  attempts: { type: Number, default: 0 },
  ticketId: String,
  expiresAt: { type: Date, default: () => new Date(Date.now() + 24 * 60 * 60_000) },
});
jobSchema.index({ state: 1, nextAt: 1, leaseUntil: 1 });
jobSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const PushJobModel = model("PushJob", jobSchema);
