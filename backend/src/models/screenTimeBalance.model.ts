import { model, Schema } from "mongoose";
import type { ScreenTimeBalance } from "../types/social.js";

const screenTimeBalanceSchema = new Schema<ScreenTimeBalance>(
  {
    groupId: { type: Schema.Types.ObjectId, required: true },
    userId: { type: Schema.Types.ObjectId, required: true },
    balanceSeconds: { type: Number, required: true, default: 0 },
    earnedSeconds: { type: Number, required: true, default: 0 },
    spentSeconds: { type: Number, required: true, default: 0 },
  },
  { timestamps: { createdAt: false, updatedAt: true } },
);

screenTimeBalanceSchema.index({ groupId: 1, userId: 1 }, { unique: true });

export const ScreenTimeBalanceModel = model("ScreenTimeBalance", screenTimeBalanceSchema, "screenTimeBalances");
