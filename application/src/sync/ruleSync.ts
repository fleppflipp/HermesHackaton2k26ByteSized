import * as SecureStore from "expo-secure-store";

import { api, ApiError } from "@/api/client";
import { setRuleBlockedApps } from "../../modules/app-blocker";
import appUsage from "../../modules/app-usage";

export type Position = { latitude: number; longitude: number };

const blockedByGroupKey = "ruleBlockedByGroup";
const lastUsageSyncKey = "lastUsageSyncMs";
const firstSyncLookbackMs = 2 * 60_000;

let running = false;

/**
 * One sync tick: asks every group which apps to block at this position, applies the union to the native
 * blocker, then uploads usage sessions since the last tick so the backend can log rule-breaking usage.
 */
export async function syncOnce(position: Position | undefined) {
  if (running) return;
  running = true;
  try {
    const groups = await api<{ id: string }[]>("/api/groups");
    await syncBlocks(groups, position);
    await uploadUsage(groups, position);
  } catch (error) {
    console.warn("Rule sync failed", error);
  } finally {
    running = false;
  }
}

async function syncBlocks(groups: { id: string }[], position: Position | undefined) {
  const previous = JSON.parse((await SecureStore.getItemAsync(blockedByGroupKey)) ?? "{}") as Record<string, string[]>;
  const results = await Promise.allSettled(
    groups.map((group) =>
      api<{ blockedAppIds: string[] }>(`/api/groups/${group.id}/rules/evaluate`, {
        method: "POST",
        body: position ? { position } : {},
      }),
    ),
  );
  // A failed request keeps that group's last answer so a network blip does not unblock apps.
  const blockedByGroup = Object.fromEntries(
    groups.map((group, index) => {
      const result = results[index];
      return [group.id, result.status === "fulfilled" ? result.value.blockedAppIds : (previous[group.id] ?? [])];
    }),
  );
  await SecureStore.setItemAsync(blockedByGroupKey, JSON.stringify(blockedByGroup));
  await setRuleBlockedApps([...new Set(Object.values(blockedByGroup).flat())]);
}

async function uploadUsage(groups: { id: string }[], position: Position | undefined) {
  if (!appUsage || !(await appUsage.hasPermission())) return;
  const now = Date.now();
  const since = Number(await SecureStore.getItemAsync(lastUsageSyncKey)) || now - firstSyncLookbackMs;
  const sessions = await appUsage.getUsageSessions(since);

  const posts = groups.flatMap((group) =>
    sessions.map(async (session) => {
      try {
        await api(`/api/groups/${group.id}/usage`, {
          method: "POST",
          body: {
            eventId: `${session.packageName}:${session.startMs}`,
            appId: session.packageName,
            startedAt: new Date(session.startMs).toISOString(),
            durationSeconds: Math.max(1, Math.round((session.endMs - session.startMs) / 1000)),
            ...(position && { position }),
          },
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
