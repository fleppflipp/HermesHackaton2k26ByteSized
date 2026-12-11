import { Types } from "mongoose";
import { z } from "zod";
import { AppError } from "../errors/AppError.js";

export const objectId = z
  .string()
  .regex(/^[a-f0-9]{24}$/i)
  .transform((value) => new Types.ObjectId(value));

export function parseActorId(value: string | undefined): Types.ObjectId {
  const parsed = objectId.safeParse(value);
  if (!parsed.success) {
    throw new AppError(400, "A valid X-User-Id is required for local social requests", "USER_ID_REQUIRED");
  }
  return parsed.data;
}

export const positionSchema = z.strictObject({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

export const appIdSchema = z.string().trim().min(1).max(150);
export const timestampSchema = z.iso.datetime({ offset: true }).transform((value) => new Date(value));
