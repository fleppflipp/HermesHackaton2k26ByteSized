import { z } from "zod";

export const userProfileSchema = z.strictObject({ displayName: z.string().trim().min(1).max(80) });
