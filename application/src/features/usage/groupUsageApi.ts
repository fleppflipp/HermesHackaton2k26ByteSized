import type { Position } from "@/hooks/useLocation";

import { request, source, userId } from "../api";

type GroupDetails = {
  members: { userId: string; profile?: { displayName: string } }[];
  balancePolicy: { enabled: boolean } | null;
};
type GroupStats = {
  members: {
    userId: string;
    screenTimeSeconds: number;
    earnedMinutes: number;
    tasksCompleted: number;
    balanceSeconds: number;
    apps: { appId: string; durationSeconds: number }[];
  }[];
  wallOfShame: {
    userId: string;
    appId: string;
    ruleId: string;
    ruleName?: string;
    durationSeconds: number;
  }[];
  balanceExceededUsage: { userId: string; appId: string; durationSeconds: number }[];
  pendingTaskUsage: { userId: string; appId: string; taskId: string; taskTitle?: string; durationSeconds: number }[];
};

export async function getTodayGroupUsage(groupId: string, signal: AbortSignal) {
  const from = new Date();
  from.setHours(0, 0, 0, 0);
  const to = new Date(from);
  to.setDate(to.getDate() + 1);
  const window = new URLSearchParams({ from: from.toISOString(), to: to.toISOString() });
  const groupPath = `/groups/${encodeURIComponent(groupId)}`;
  const [details, stats] = await Promise.all([
    request<GroupDetails>(groupPath, { signal }),
    request<GroupStats>(`${groupPath}/stats?${window.toString()}`, { signal }),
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
      balanceSeconds: details.balancePolicy ? member.balanceSeconds : undefined,
      apps: member.apps.map((app) => ({ id: app.appId, label: app.appId, durationSeconds: app.durationSeconds })),
      locationLogs: stats.wallOfShame
        .filter((entry) => entry.userId === member.userId)
        .map((entry) => ({
          id: `${entry.ruleId}/${entry.appId}`,
          title: entry.ruleName ?? "Location rule",
          app: entry.appId,
          seconds: entry.durationSeconds,
        })),
      balanceLogs: stats.balanceExceededUsage
        .filter((entry) => entry.userId === member.userId)
        .map((entry) => ({ id: entry.appId, app: entry.appId, seconds: entry.durationSeconds })),
    })),
    pendingLogs: stats.pendingTaskUsage.map((entry) => ({
      id: `${entry.taskId}/${entry.userId}/${entry.appId}`,
      title: entry.taskTitle ?? "Pending task",
      member: nameFor(entry.userId),
      app: entry.appId,
      seconds: entry.durationSeconds,
    })),
  };
}

type SharedLocation = { userId: string; displayName: string; position: Position; updatedAt: string };

export async function getGroupLocations(groupId: string, signal: AbortSignal) {
  const locations = await request<SharedLocation[]>(`/groups/${encodeURIComponent(groupId)}/locations`, { signal });
  return locations.map(({ userId: id, displayName, position, updatedAt }) => ({
    id,
    name: id === userId ? "You" : displayName,
    self: id === userId,
    position,
    updatedAt: new Date(updatedAt),
  }));
}

async function updateMyLocation(groupId: string, init: RequestInit) {
  const { uri, headers } = source(`/groups/${encodeURIComponent(groupId)}/locations/me`);
  const response = await fetch(uri, { ...init, headers: { ...headers, ...init.headers } });
  if (!response.ok) throw new Error("Could not update your location.");
}

export function shareLocation(groupId: string, position: Position) {
  return updateMyLocation(groupId, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ position }),
  });
}

export function stopSharingLocation(groupId: string) {
  return updateMyLocation(groupId, { method: "DELETE" });
}
