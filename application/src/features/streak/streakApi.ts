import { request } from "@/features/api";

export const FULL_TREE_DAYS = 20;

export type Streak = { streakDays: number; completedToday: boolean };

export function getStreak(signal: AbortSignal) {
  return request<Streak>("/users/me/streak", { signal });
}
