import * as SecureStore from "expo-secure-store";

import { apiRequest, ApiError } from "@/api/client";
import { getSessionToken } from "@/auth";
import { syncBalances } from "@/features/balance/sync";
import type { Position } from "@/hooks/useLocation";
import { setRuleBlockedApps, setLocationZones, type LocationZone } from "../../modules/app-blocker";
import appUsage from "../../modules/app-usage";

type GroupPolicy = { id: string; name: string; rules: { _id: string; name: string }[]; balanceAppIds: Set<string> };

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
    await syncBalances().catch(() => console.warn("Balance sync failed; retaining the last server budgets"));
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
      const { balancePolicy, name, rules } = await apiRequest<{
        name: string;
        rules: { _id: string; name: string }[];
        balancePolicy: { enabled: boolean; appIds: string[] } | null;
      }>(`/api/groups/${id}`, { token });
      return { id, name, rules, balanceAppIds: new Set(balancePolicy?.enabled ? balancePolicy.appIds : []) };
    }),
  );
}

async function syncBlocks(token: string, groups: GroupPolicy[], position: Position | undefined) {
  const key = `${blockedByGroupKey}.${groups[0].id}`;
  const zoneKey = `locationZones.${groups[0].id}`;
  const previous = JSON.parse((await SecureStore.getItemAsync(key)) ?? "{}") as Record<string, string[]>;
  const previousZones = JSON.parse((await SecureStore.getItemAsync(zoneKey)) ?? "{}") as Record<string, LocationZone[]>;
  const results = await Promise.allSettled(
    groups.map(({ id }) =>
      apiRequest<{ decisions: { source: string; sourceId: string; effect: string; appId: string }[] }>(
        `/api/groups/${id}/rules/evaluate`,
        {
          method: "POST",
          body: position ? { position } : {},
          token,
        },
      ),
    ),
  );
  // A failed request keeps that group's last answer so a network blip does not unblock apps.
  const blockedByGroup = Object.fromEntries(
    groups.map(({ id }, index) => {
      const result = results[index];
      return [
        id,
        result.status === "fulfilled"
          ? [
              ...result.value.decisions
                .filter((decision) => decision.source !== "balance" && decision.effect === "block")
                .map((decision) => decision.appId),
              ...(!position ? (previousZones[id] ?? []).flatMap((zone) => zone.appIds) : []),
            ]
          : (previous[id] ?? []),
      ];
    }),
  );
  const zonesByGroup = Object.fromEntries(
    groups.map((group, index) => {
      const result = results[index];
      if (result.status === "rejected") return [group.id, previousZones[group.id] ?? []];
      if (!position) return [group.id, previousZones[group.id] ?? []];
      const zones = new Map<string, LocationZone>();
      for (const decision of result.value.decisions) {
        if (decision.source !== "location" || decision.effect !== "block") continue;
        const zone = zones.get(decision.sourceId) ?? {
          key: `${group.id}:${decision.sourceId}`,
          name: `${group.name} · ${group.rules.find((rule) => rule._id === decision.sourceId)?.name ?? "Location rule"}`,
          appIds: [],
        };
        zone.appIds.push(decision.appId);
        zones.set(decision.sourceId, zone);
      }
      return [group.id, [...zones.values()]];
    }),
  );
  if ((await getSessionToken()) !== token) return;
  await SecureStore.setItemAsync(key, JSON.stringify(blockedByGroup));
  await SecureStore.setItemAsync(zoneKey, JSON.stringify(zonesByGroup));
  await setRuleBlockedApps([...new Set(Object.values(blockedByGroup).flat())]);
  await setLocationZones(Object.values(zonesByGroup).flat());
}

async function uploadUsage(token: string, groups: GroupPolicy[], position: Position | undefined) {
  if (!appUsage || !(await appUsage.hasPermission())) return;
  const now = Date.now();
  const key = `${lastUsageSyncKey}.${groups[0].id}`;
  const since = Number(await SecureStore.getItemAsync(key)) || now - firstSyncLookbackMs;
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
  await SecureStore.setItemAsync(key, String(now));
}
