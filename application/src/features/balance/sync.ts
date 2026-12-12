import { apiRequest, ApiError } from "@/api/client";
import { getSessionToken } from "@/auth";
import {
  ackBalanceUsage,
  prepareBalanceUsage,
  setBalanceBlockedApps,
  setBalanceBudgets,
  type BalanceBudget,
} from "../../../modules/app-blocker";
import type { Policy } from "./balanceApi";

let running: Promise<boolean> | undefined;
export function syncBalances() {
  if (running) return running;
  running = sync().finally(() => {
    running = undefined;
  });
  return running;
}
async function sync() {
  const token = await getSessionToken();
  if (!token) return false;
  const [groups, solo, { user }] = await Promise.all([
    apiRequest<{ id: string }[]>("/api/groups", { token }),
    apiRequest<{ id: string }>("/api/groups/solo", { method: "PUT", token }),
    apiRequest<{ user: { id: string } }>("/api/auth/me", { token }),
  ]);
  const blocked = new Set<string>();
  const budgets: BalanceBudget[] = [];
  let usageAvailable = true;
  let failure: Error | undefined;
  // Each scope syncs on its own, so one failing group does not hold back the others.
  for (const id of [solo.id, ...groups.map((g) => g.id)]) {
    try {
      if (!(await syncScope(id, user.id, token, blocked, budgets))) usageAvailable = false;
    } catch (error) {
      failure ??= error instanceof Error ? error : new Error(String(error));
    }
  }
  if (failure) throw failure;
  if ((await getSessionToken()) !== token) return false;
  await setBalanceBudgets(budgets);
  await setBalanceBlockedApps([...blocked]);
  return usageAvailable;
}
async function syncScope(id: string, userId: string, token: string, blocked: Set<string>, budgets: BalanceBudget[]) {
  const path = `/api/groups/${id}`;
  const { balancePolicy, name } = await apiRequest<{ balancePolicy: Policy | null; name: string }>(path, { token });
  const key = `${userId}:${id}`;
  if (!balancePolicy) return true;
  if (!balancePolicy.enabled) {
    await prepareBalanceUsage(key, []);
    return true;
  }
  const events = await prepareBalanceUsage(key, balancePolicy.appIds);
  for (const event of events ?? []) {
    try {
      await apiRequest(path + "/usage", {
        method: "POST",
        token,
        body: {
          eventId: event.eventId,
          appId: event.appId,
          startedAt: new Date(event.startedAtMs).toISOString(),
          durationSeconds: event.durationSeconds,
        },
      });
    } catch (error) {
      // Permanently rejected events must not hold up the rest of the usage queue.
      if (!(error instanceof ApiError && error.status === 400)) throw error;
    }
    await ackBalanceUsage(key, event.eventId);
  }
  const evaluated = await apiRequest<{
    decisions: { source: string; effect: string; appId: string }[];
    balance: { balanceSeconds: number } | null;
  }>(path + "/rules/evaluate", { method: "POST", token, body: {} });
  if (evaluated.balance && events !== null)
    budgets.push({
      scope: key,
      name,
      appIds: balancePolicy.appIds,
      effect: balancePolicy.effect,
      balanceSeconds: evaluated.balance.balanceSeconds,
    });
  for (const decision of evaluated.decisions)
    if (decision.source === "balance" && decision.effect === "block") blocked.add(decision.appId);
  return events !== null;
}
