import type { Position } from "@/hooks/useLocation";

declare const process: {
  env: {
    EXPO_PUBLIC_API_URL?: string;
    EXPO_PUBLIC_DEV_USER_ID?: string;
  };
};

const apiUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, "");
const userId = process.env.EXPO_PUBLIC_DEV_USER_ID?.trim();

export const isGroupUsageConfigured = __DEV__ && Boolean(apiUrl && userId);

export type Group = { id: string; name: string };
type GroupDetails = {
  members: { userId: string; profile?: { displayName: string } }[];
};
type GroupStats = {
  members: {
    userId: string;
    screenTimeSeconds: number;
    earnedMinutes: number;
    tasksCompleted: number;
    apps: { appId: string; durationSeconds: number }[];
  }[];
  wallOfShame: {
    userId: string;
    appId: string;
    ruleId: string;
    ruleName?: string;
    durationSeconds: number;
  }[];
};

async function send(path: string, init: { method?: "GET" | "PUT" | "DELETE"; body?: unknown; signal?: AbortSignal }) {
  if (!isGroupUsageConfigured || !apiUrl || !userId) {
    throw new Error("Missing development API configuration");
  }
  const response = await fetch(`${apiUrl}/api${path}`, {
    method: init.method,
    headers: { "X-User-Id": userId, ...(init.body !== undefined && { "Content-Type": "application/json" }) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: init.signal,
  });
  if (!response.ok) {
    throw new Error(`Group API returned ${response.status}`);
  }
  return response;
}

async function get<T>(path: string, signal: AbortSignal): Promise<T> {
  return (await (await send(path, { signal })).json()) as T;
}

export function getGroups(signal: AbortSignal) {
  return get<Group[]>("/groups", signal);
}

export async function getTodayGroupUsage(groupId: string, signal: AbortSignal) {
  const from = new Date();
  from.setHours(0, 0, 0, 0);
  const to = new Date(from);
  to.setDate(to.getDate() + 1);
  const window = new URLSearchParams({ from: from.toISOString(), to: to.toISOString() });
  const groupPath = `/groups/${encodeURIComponent(groupId)}`;
  const [details, stats] = await Promise.all([
    get<GroupDetails>(groupPath, signal),
    get<GroupStats>(`${groupPath}/stats?${window.toString()}`, signal),
  ]);
  const names = new Map(details.members.map((member) => [member.userId, member.profile?.displayName]));
  const nameFor = (id: string) => (id === userId ? "You" : (names.get(id) ?? "Group member"));

  return {
    total: stats.members.reduce((seconds, member) => seconds + member.screenTimeSeconds, 0),
    members: stats.members.map((member) => ({
      id: member.userId,
      name: nameFor(member.userId),
      total: member.screenTimeSeconds,
      earnedMinutes: member.earnedMinutes,
      tasksCompleted: member.tasksCompleted,
      apps: member.apps.map((app) => ({ id: app.appId, label: app.appId, durationSeconds: app.durationSeconds })),
    })),
    locationLogs: stats.wallOfShame.map((entry) => ({
      id: `${entry.ruleId}/${entry.userId}/${entry.appId}`,
      title: entry.ruleName ?? "Location rule",
      member: nameFor(entry.userId),
      app: entry.appId,
      seconds: entry.durationSeconds,
    })),
  };
}

type SharedLocation = { userId: string; displayName: string; position: Position; updatedAt: string };

export async function getGroupLocations(groupId: string, signal: AbortSignal) {
  const locations = await get<SharedLocation[]>(`/groups/${encodeURIComponent(groupId)}/locations`, signal);
  return locations.map(({ userId: id, displayName, position, updatedAt }) => ({
    id,
    name: id === userId ? "You" : displayName,
    self: id === userId,
    position,
    updatedAt: new Date(updatedAt),
  }));
}

export async function shareLocation(groupId: string, position: Position) {
  await send(`/groups/${encodeURIComponent(groupId)}/locations/me`, { method: "PUT", body: { position } });
}

export async function stopSharingLocation(groupId: string) {
  await send(`/groups/${encodeURIComponent(groupId)}/locations/me`, { method: "DELETE" });
}
