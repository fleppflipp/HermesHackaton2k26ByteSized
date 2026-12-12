import { getGroups, request, userId } from "@/features/api";
import { ackBalanceUsage, prepareBalanceUsage, setBalanceBlockedApps } from "../../../modules/app-blocker";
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
  const signal = new AbortController().signal;
  const [groups, solo] = await Promise.all([
    getGroups(signal),
    request<{ id: string }>("/groups/solo", { method: "PUT" }),
  ]);
  const blocked = new Set<string>();
  let usageAvailable = true;
  for (const id of [solo.id, ...groups.map((g) => g.id)]) {
    const path = `/groups/${id}`;
    const { balancePolicy } = await request<{ balancePolicy: Policy | null }>(path);
    const key = `${userId}:${id}`;
    if (!balancePolicy) continue;
    if (!balancePolicy.enabled) {
      await prepareBalanceUsage(key, []);
      continue;
    }
    const events = await prepareBalanceUsage(key, balancePolicy.appIds);
    if (events === null) usageAvailable = false;
    for (const event of events ?? []) {
      await request(path + "/usage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId: event.eventId,
          appId: event.appId,
          startedAt: new Date(event.startedAtMs).toISOString(),
          durationSeconds: event.durationSeconds,
        }),
      });
      await ackBalanceUsage(key, event.eventId);
    }
    const result = await request<{ decisions: { source: string; effect: string; appId: string }[] }>(
      path + "/rules/evaluate",
      { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" },
    );
    for (const decision of result.decisions)
      if (decision.source === "balance" && decision.effect === "block") blocked.add(decision.appId);
  }
  await setBalanceBlockedApps([...blocked]);
  return usageAvailable;
}
