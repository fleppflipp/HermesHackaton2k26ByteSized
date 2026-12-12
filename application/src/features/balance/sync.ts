import { apiRequest } from "@/api/client";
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
  for (const id of [solo.id, ...groups.map((g) => g.id)]) {
    const path = `/api/groups/${id}`;
    const { balancePolicy, name } = await apiRequest<{ balancePolicy: Policy | null; name: string }>(path, { token });
    const key = `${user.id}:${id}`;
    if (!balancePolicy) continue;
    if (!balancePolicy.enabled) {
      await prepareBalanceUsage(key, []);
      continue;
    }
    const events = await prepareBalanceUsage(key, balancePolicy.appIds);
    if (events === null) usageAvailable = false;
    for (const event of events ?? []) {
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
      await ackBalanceUsage(key, event.eventId);
    }
    const result = await apiRequest<{
      decisions: { source: string; effect: string; appId: string }[];
      balance: { balanceSeconds: number } | null;
    }>(path + "/rules/evaluate", { method: "POST", token, body: {} });
    if (result.balance && events !== null)
      budgets.push({
        scope: key,
        name,
        appIds: balancePolicy.appIds,
        effect: balancePolicy.effect,
        balanceSeconds: result.balance.balanceSeconds,
      });
    for (const decision of result.decisions)
      if (decision.source === "balance" && decision.effect === "block") blocked.add(decision.appId);
  }
  if ((await getSessionToken()) !== token) return false;
  await setBalanceBudgets(budgets);
  await setBalanceBlockedApps([...blocked]);
  return usageAvailable;
}
