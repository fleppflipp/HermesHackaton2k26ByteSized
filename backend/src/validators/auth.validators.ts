import { z } from "zod";

export const googleLoginSchema = z.strictObject({ idToken: z.string().min(1).max(16384) });
