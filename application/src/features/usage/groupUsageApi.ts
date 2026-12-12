import { request, userId } from "../api";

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
    })),
    locationLogs: stats.wallOfShame.map((entry) => ({
      id: `${entry.ruleId}/${entry.userId}/${entry.appId}`,
      title: entry.ruleName ?? "Location rule",
      member: nameFor(entry.userId),
      app: entry.appId,
      seconds: entry.durationSeconds,
    })),
    balanceLogs: stats.balanceExceededUsage.map((entry) => ({
      id: `${entry.userId}/${entry.appId}`,
      member: nameFor(entry.userId),
      app: entry.appId,
      seconds: entry.durationSeconds,
    })),
  };
}
