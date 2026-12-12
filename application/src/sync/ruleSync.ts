import * as SecureStore from "expo-secure-store";

import { apiRequest, ApiError } from "@/api/client";
import { getSessionToken } from "@/auth";
import type { Position } from "@/hooks/useLocation";
import { setRuleBlockedApps } from "../../modules/app-blocker";
import appUsage from "../../modules/app-usage";

type GroupPolicy = { id: string; balanceAppIds: Set<string> };

const blockedByGroupKey = "ruleBlockedByGroup";
const lastUsageSyncKey = "lastUsageSyncMs";
const firstSyncLookbackMs = 2 * 60_000;

let running = false;

/**
 * One sync tick for the signed-in user: asks every group (and the solo group) which apps to block at this
 * position, applies the union to the native blocker, then uploads usage sessions since the last tick so the
 * backend can log rule-breaking usage. Does nothing while signed out.
 */
export async function syncOnce(position: Position | undefined) {
  if (running) return;
  running = true;
  try {
    const token = await getSessionToken();
    if (!token) return;
    const groups = await loadGroups(token);
    await syncBlocks(token, groups, position);
    await uploadUsage(token, groups, position);
  } catch (error) {
    console.warn("Rule sync failed", error);
  } finally {
    running = false;
  }
}

async function loadGroups(token: string): Promise<GroupPolicy[]> {
  const [groups, solo] = await Promise.all([
    apiRequest<{ id: string }[]>("/api/groups", { token }),
    apiRequest<{ id: string }>("/api/groups/solo", { method: "PUT", token }),
  ]);
  return Promise.all(
    [solo, ...groups].map(async ({ id }) => {
      const { balancePolicy } = await apiRequest<{ balancePolicy: { enabled: boolean; appIds: string[] } | null }>(
        `/api/groups/${id}`,
        { token },
      );
      return { id, balanceAppIds: new Set(balancePolicy?.enabled ? balancePolicy.appIds : []) };
    }),
  );
}

async function syncBlocks(token: string, groups: GroupPolicy[], position: Position | undefined) {
  const previous = JSON.parse((await SecureStore.getItemAsync(blockedByGroupKey)) ?? "{}") as Record<string, string[]>;
  const results = await Promise.allSettled(
    groups.map(({ id }) =>
      apiRequest<{ blockedAppIds: string[] }>(`/api/groups/${id}/rules/evaluate`, {
        method: "POST",
        body: position ? { position } : {},
        token,
      }),
    ),
  );
  // A failed request keeps that group's last answer so a network blip does not unblock apps.
  const blockedByGroup = Object.fromEntries(
    groups.map(({ id }, index) => {
      const result = results[index];
      return [id, result.status === "fulfilled" ? result.value.blockedAppIds : (previous[id] ?? [])];
    }),
  );
  await SecureStore.setItemAsync(blockedByGroupKey, JSON.stringify(blockedByGroup));
  await setRuleBlockedApps([...new Set(Object.values(blockedByGroup).flat())]);
}

async function uploadUsage(token: string, groups: GroupPolicy[], position: Position | undefined) {
  if (!appUsage || !(await appUsage.hasPermission())) return;
  const now = Date.now();
  const since = Number(await SecureStore.getItemAsync(lastUsageSyncKey)) || now - firstSyncLookbackMs;
  const sessions = await appUsage.getUsageSessions(since);

  const posts = groups.flatMap(({ id, balanceAppIds }) =>
    sessions
      // The balance sync (features/balance/sync.ts) already uploads usage of balance apps; skip them to avoid
      // counting the same time twice.
      .filter((session) => !balanceAppIds.has(session.packageName))
      .map(async (session) => {
        try {
          await apiRequest(`/api/groups/${id}/usage`, {
            method: "POST",
            body: {
              eventId: `${session.packageName}:${session.startMs}`,
              appId: session.packageName,
              startedAt: new Date(session.startMs).toISOString(),
              durationSeconds: Math.max(1, Math.round((session.endMs - session.startMs) / 1000)),
              ...(position && { position }),
            },
            token,
          });
        } catch (error) {
          // Usage from before joining a group is rejected for good; retrying would never succeed.
          if (!(error instanceof ApiError && error.code === "INVALID_USAGE_TIME")) throw error;
        }
      }),
  );
  // Only move the window forward when everything was stored; the backend dedupes retries by eventId.
  await Promise.all(posts);
  await SecureStore.setItemAsync(lastUsageSyncKey, String(now));
}
