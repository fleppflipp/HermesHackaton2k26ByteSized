import { model, Schema } from "mongoose";
import type { ScreenTimeTransaction } from "../types/social.js";

const screenTimeTransactionSchema = new Schema<ScreenTimeTransaction>(
  {
    groupId: { type: Schema.Types.ObjectId, required: true },
    userId: { type: Schema.Types.ObjectId, required: true },
    type: { type: String, enum: ["initial_grant", "task_reward", "app_usage"], required: true },
    sourceId: { type: String, required: true },
    deltaSeconds: { type: Number, required: true },
    appId: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

screenTimeTransactionSchema.index({ groupId: 1, userId: 1, type: 1, sourceId: 1 }, { unique: true });
screenTimeTransactionSchema.index({ groupId: 1, userId: 1, createdAt: -1 });

export const ScreenTimeTransactionModel = model(
  "ScreenTimeTransaction",
  screenTimeTransactionSchema,
  "screenTimeTransactions",
);
