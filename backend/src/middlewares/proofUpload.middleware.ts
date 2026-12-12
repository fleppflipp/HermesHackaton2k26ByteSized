import { raw } from "express";
import { MAX_PROOF_VIDEO_BYTES } from "../config/proof.config.js";

export const proofBody = raw({
  type: ["image/png", "image/jpeg", "image/webp", "video/mp4", "video/quicktime"],
  limit: MAX_PROOF_VIDEO_BYTES,
});
