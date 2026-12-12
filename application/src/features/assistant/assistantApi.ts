import { sendJson } from "@/features/api";

// Mirrors the backend limit (ASSISTANT_MAX_MESSAGES): only the latest messages are sent as context.
const MAX_CONTEXT_MESSAGES = 12;

export type ChatMessage = { role: "user" | "assistant"; content: string };
export type PendingAction = { id: string; summary: string[]; expiresAt: string };
type Reply = { reply: string; action: PendingAction | null };

type StepResult =
  | { ok: false; step: number; error: string }
  | { ok: true; type: "create_group"; group: { name: string } }
  | { ok: true; type: "create_task"; task: { title: string } }
  | { ok: true; type: "create_invite"; invite: { token: string } };

export function askAssistant(messages: ChatMessage[]) {
  return sendJson<Reply>("/assistant/messages", "POST", {
    messages: messages.slice(-MAX_CONTEXT_MESSAGES),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
}

export async function confirmAction(id: string) {
  const { results } = await sendJson<{ results: StepResult[] }>(`/assistant/actions/${id}/confirm`, "POST");
  return results
    .map((result) => {
      if (!result.ok) return `Step ${result.step} failed: ${result.error}`;
      if (result.type === "create_group") return `Created the group "${result.group.name}".`;
      if (result.type === "create_task") return `Added the task "${result.task.title}".`;
      return `Invite token, valid for 24 hours:\n${result.invite.token}`;
    })
    .join("\n\n");
}
