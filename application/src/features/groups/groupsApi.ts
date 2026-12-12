import { request, sendJson, type Group } from "../api";

export type GroupMember = {
  userId: string;
  role: "owner" | "member";
  joinedAt: string;
  profile?: {
    displayName: string;
    avatarUrl?: string | null;
  };
};

export type GroupDetails = Group & {
  members: GroupMember[];
};

export type GroupInvite = {
  token: string;
  url: string;
  expiresAt: string;
};

export type GroupProfileInput = {
  name: string;
  description: string;
};

// Matches a bare token, the shared web link (…/invite#token) or the app link (prezent://groups?invite=token).
const INVITE_TOKEN_PATTERN = /(?:^|[#=])([A-Za-z0-9_-]{43})$/;

export function validateGroupProfile({ name, description }: GroupProfileInput): GroupProfileInput {
  const trimmedName = name.trim();
  const trimmedDescription = description.trim();
  if (!trimmedName) throw new Error("Enter a group name.");
  if (trimmedName.length > 80) throw new Error("Group name must be 80 characters or fewer.");
  if (trimmedDescription.length > 500) throw new Error("Description must be 500 characters or fewer.");
  return { name: trimmedName, description: trimmedDescription };
}

export function readInviteToken(rawInvite: string): string {
  const token = INVITE_TOKEN_PATTERN.exec(rawInvite.trim())?.[1];
  if (!token) throw new Error("Paste the full invite link you received.");
  return token;
}

export function getGroupDetails(groupId: string, signal: AbortSignal) {
  return request<GroupDetails>(`/groups/${encodeURIComponent(groupId)}`, { signal });
}

export function createGroup(input: GroupProfileInput) {
  return sendJson<Group>("/groups", "POST", validateGroupProfile(input));
}

export function updateGroup(groupId: string, input: GroupProfileInput) {
  return sendJson<void>(`/groups/${encodeURIComponent(groupId)}`, "PUT", validateGroupProfile(input));
}

export function joinGroup(rawInvite: string) {
  return sendJson<Group>("/groups/join", "POST", { token: readInviteToken(rawInvite) });
}

export function createInvite(groupId: string) {
  return sendJson<GroupInvite>(`/groups/${encodeURIComponent(groupId)}/invite`, "POST");
}

export function revokeInvite(groupId: string) {
  return sendJson<void>(`/groups/${encodeURIComponent(groupId)}/invite`, "DELETE");
}
