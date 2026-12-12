import { Types } from "mongoose";
import { z } from "zod";

export const objectId = z
  .string()
  .regex(/^[a-f0-9]{24}$/i)
  .transform((value) => new Types.ObjectId(value));

export const positionSchema = z.strictObject({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

export const appIdSchema = z.string().trim().min(1).max(150);
export const timestampSchema = z.iso.datetime({ offset: true }).transform((value) => new Date(value));
