import { z } from "zod";
import { ASSISTANT_MAX_MESSAGE_CHARS, ASSISTANT_MAX_MESSAGES } from "../config/assistant.config.js";
import { objectId } from "./social.validators.js";

function isTimeZone(value: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const assistantMessageSchema = z.strictObject({
  messages: z
    .array(
      z.strictObject({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(ASSISTANT_MAX_MESSAGE_CHARS),
      }),
    )
    .min(1)
    .max(ASSISTANT_MAX_MESSAGES)
    .refine((messages) => messages.at(-1)?.role === "user", "The last message must come from the user"),
  groupId: objectId.optional(),
  timeZone: z.string().refine(isTimeZone, "Unknown time zone").default("UTC"),
});
