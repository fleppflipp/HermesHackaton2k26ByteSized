import { model, Schema } from "mongoose";
import type { ProofFile } from "../types/social.js";

const proofFileSchema = new Schema<ProofFile>({
  groupId: { type: Schema.Types.ObjectId, required: true },
  userId: { type: Schema.Types.ObjectId, required: true },
  type: { type: String, enum: ["video", "screen_recording", "screenshot"], required: true },
  mimeType: { type: String, required: true },
  sizeBytes: { type: Number, required: true },
  sha256: { type: String, required: true },
  durationSeconds: { type: Number },
  claimedAt: { type: Date },
  createdAt: { type: Date, required: true, default: Date.now },
});

proofFileSchema.index({ groupId: 1, userId: 1, sha256: 1 }, { unique: true });

export const ProofFileModel = model("ProofFile", proofFileSchema, "proofFiles");
