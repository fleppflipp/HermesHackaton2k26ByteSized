import { model, Schema } from "mongoose";
import type { AssistantAction } from "../types/assistant.js";

const assistantActionSchema = new Schema<AssistantAction>({
  userId: { type: Schema.Types.ObjectId, required: true },
  summary: { type: [String], required: true },
  steps: { type: Schema.Types.Mixed, required: true },
  status: { type: String, enum: ["pending", "confirmed"], required: true },
  expiresAt: { type: Date, required: true },
});

assistantActionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AssistantActionModel = model("AssistantAction", assistantActionSchema, "assistantActions");
