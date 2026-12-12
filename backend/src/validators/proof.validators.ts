import { z } from "zod";
import { mediaProofTypes } from "../types/social.js";

const decimal = z
  .string()
  .regex(/^\d+(?:\.\d+)?$/)
  .transform(Number);

export const proofUploadQuerySchema = z.union([
  z.strictObject({ type: z.enum(mediaProofTypes) }),
  z.strictObject({
    type: z.enum(["video", "screen_recording"]),
    originalDurationSeconds: decimal.pipe(z.number().min(1).max(3600)),
    speedMultiplier: decimal.pipe(z.number().min(1).max(90)),
  }),
]);
