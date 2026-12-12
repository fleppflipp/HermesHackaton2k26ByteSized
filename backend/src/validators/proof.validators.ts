import { z } from "zod";

export const proofUploadQuerySchema = z.strictObject({
  type: z.enum(["screenshot", "video", "screen_recording"]),
});
