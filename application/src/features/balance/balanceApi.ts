import { request } from "@/features/api";

export type Policy = { enabled: boolean; appIds: string[]; effect: "block" | "log"; startingBalanceMinutes: number };
export type Balance = { balanceSeconds: number; earnedSeconds: number; spentSeconds: number };
export type Transaction = { _id: string; type: string; appId?: string; deltaSeconds: number; createdAt: string };
export async function loadBalance(id: string | undefined, signal: AbortSignal) {
  const scope = id ?? (await request<{ id: string }>("/groups/solo", { method: "PUT", signal })).id;
  const path = `/groups/${scope}`;
  const details = await request<{ role: "owner" | "member"; balancePolicy: Policy | null }>(path, { signal });
  const [balance, transactions] = await Promise.all([
    details.balancePolicy ? request<Balance>(path + "/balance", { signal }) : Promise.resolve(null),
    request<Transaction[]>(path + "/balance/transactions", { signal }),
  ]);
  return { path, details, balance, transactions };
}
export function savePolicy(path: string, policy: Policy) {
  return request(path + "/balance-policy", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(policy),
  });
}
export function signed(seconds: number) {
  const n = Math.abs(seconds);
  return `${seconds < 0 ? "−" : seconds > 0 ? "+" : ""}${Math.floor(n / 60)} min ${n % 60} s`;
}
