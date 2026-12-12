import { z } from "zod";

export const googleLoginSchema = z.strictObject({ idToken: z.string().min(1).max(16384) });
export const pushTokenSchema = z.strictObject({
  token: z
    .string()
    .regex(/^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]+\]$/)
    .max(255),
});
