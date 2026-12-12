import { z } from "zod";
import { mediaProofTypes } from "../types/social.js";
import { appIdSchema, objectId, positionSchema, timestampSchema } from "./social.validators.js";

const proofSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("step_count"), stepCount: z.int().nonnegative() }),
  z.strictObject({
    type: z.enum(mediaProofTypes),
    fileId: z.string().regex(/^[a-f0-9]{24}$/),
  }),
]);

export const submitTaskSchema = z.strictObject({ proof: proofSchema });

export const approveSubmissionSchema = z.strictObject({ attempt: z.int().positive() });

export const listSubmissionsSchema = z.strictObject({
  taskId: objectId.optional(),
  view: z.literal("tasks").optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const evaluateRulesSchema = z.strictObject({ position: positionSchema.optional() });

export const appUsageSchema = z.strictObject({
  eventId: z.string().trim().min(1).max(100),
  appId: appIdSchema,
  startedAt: timestampSchema,
  durationSeconds: z.int().positive().max(86_400),
  position: positionSchema.optional(),
});

export const statsWindowSchema = z
  .strictObject({ from: timestampSchema.optional(), to: timestampSchema.optional() })
  .refine(({ from, to }) => !from || !to || from < to);

export const shareLocationSchema = z.strictObject({ position: positionSchema });

export const listBalanceTransactionsSchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
