import type { Types } from "mongoose";
import type { GroupTask } from "./social.js";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export type ActionStep =
  | { type: "create_group"; name: string; description: string }
  | { type: "create_task"; groupId: string; task: Omit<GroupTask, "_id"> }
  | { type: "create_invite"; groupId: string };

export interface AssistantAction {
  userId: Types.ObjectId;
  summary: string[];
  steps: ActionStep[];
  status: "pending" | "confirmed";
  expiresAt: Date;
}

export interface AssistantReply {
  reply: string;
  action: { id: string; summary: string[]; expiresAt: Date } | null;
}

export type Assistant = (
  actorId: Types.ObjectId,
  input: { messages: ChatMessage[]; groupId?: Types.ObjectId; timeZone: string },
) => Promise<AssistantReply>;
