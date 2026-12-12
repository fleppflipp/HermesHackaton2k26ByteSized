import { getGroups, request, result, source, userId } from "@/features/api";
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
  let failure: Error | undefined;
  // Each scope syncs on its own, so one failing group does not hold back the others.
  for (const id of [solo.id, ...groups.map((g) => g.id)]) {
    try {
      if (!(await syncScope(id, blocked))) usageAvailable = false;
    } catch (error) {
      failure ??= error instanceof Error ? error : new Error(String(error));
    }
  }
  if (failure) throw failure;
  await setBalanceBlockedApps([...blocked]);
  return usageAvailable;
}
async function syncScope(id: string, blocked: Set<string>) {
  const path = `/groups/${id}`;
  const { balancePolicy } = await request<{ balancePolicy: Policy | null }>(path);
  const key = `${userId}:${id}`;
  if (!balancePolicy) return true;
  if (!balancePolicy.enabled) {
    await prepareBalanceUsage(key, []);
    return true;
  }
  const events = await prepareBalanceUsage(key, balancePolicy.appIds);
  for (const event of events ?? []) {
    const { uri, headers } = source(path + "/usage");
    const response = await fetch(uri, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({
        eventId: event.eventId,
        appId: event.appId,
        startedAt: new Date(event.startedAtMs).toISOString(),
        durationSeconds: event.durationSeconds,
      }),
    });
    // A 400 is a permanent rejection (e.g. usage before rejoining, a skewed clock). Retrying it
    // would fail forever and keep every later event in the queue from being debited, so drop it.
    if (response.status !== 400) await result(response);
    await ackBalanceUsage(key, event.eventId);
  }
  const evaluated = await request<{ decisions: { source: string; effect: string; appId: string }[] }>(
    path + "/rules/evaluate",
    { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" },
  );
  for (const decision of evaluated.decisions)
    if (decision.source === "balance" && decision.effect === "block") blocked.add(decision.appId);
  return events !== null;
}
