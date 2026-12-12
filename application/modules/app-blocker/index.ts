import { PermissionsAndroid, Platform } from "react-native";
import { requireOptionalNativeModule } from "expo-modules-core";

export type InstalledApp = {
  packageName: string;
  appName: string;
};

type AppBlockerNativeModule = {
  isAccessibilityServiceEnabled(): Promise<boolean>;
  openAccessibilitySettings(): Promise<void>;
  getInstalledApps(): Promise<InstalledApp[]>;
  getBlockedApps(): Promise<string[]>;
  setBlockedApps(packages: string[]): Promise<void>;
  setRuleBlockedApps(packages: string[]): Promise<void>;
  setBalanceBlockedApps?(packages: string[]): Promise<void>;
  setBalanceBudgets?(payload: string): Promise<void>;
  setLocationZones?(payload: string): Promise<void>;
  prepareBalanceUsage?(scope: string, appIds: string[]): Promise<BalanceUsage[] | null>;
  ackBalanceUsage?(scope: string, eventId: string): Promise<void>;
  isBlockingEnabled(): Promise<boolean>;
  setBlockingEnabled(enabled: boolean): Promise<void>;
  getTodayUsage?: () => Promise<AppUsage[] | null>;
  openUsageAccessSettings?: () => Promise<void>;
};

export type AppUsage = InstalledApp & { durationSeconds: number };
export type BalanceUsage = { eventId: string; appId: string; startedAtMs: number; durationSeconds: number };
export type BalanceBudget = {
  scope: string;
  name: string;
  appIds: string[];
  balanceSeconds: number;
  effect: "block" | "log";
};
export type LocationZone = { key: string; name: string; appIds: string[] };

const nativeModule =
  Platform.OS === "android" ? requireOptionalNativeModule<AppBlockerNativeModule>("AppBlocker") : null;

export function isSupported(): boolean {
  return nativeModule !== null;
}

export async function isAccessibilityServiceEnabled(): Promise<boolean> {
  return (await nativeModule?.isAccessibilityServiceEnabled()) ?? false;
}

export async function openAccessibilitySettings(): Promise<void> {
  await nativeModule?.openAccessibilitySettings();
}

export async function getInstalledApps(): Promise<InstalledApp[]> {
  return (await nativeModule?.getInstalledApps()) ?? [];
}

export async function getBlockedApps(): Promise<string[]> {
  return (await nativeModule?.getBlockedApps()) ?? [];
}

export async function setBlockedApps(packages: string[]): Promise<void> {
  await nativeModule?.setBlockedApps(packages);
}

/** Replaces the apps blocked by group rules; kept separate from the manual list. */
export async function setRuleBlockedApps(packages: string[]): Promise<void> {
  await nativeModule?.setRuleBlockedApps(packages);
}

export async function setBalanceBlockedApps(packages: string[]): Promise<void> {
  await nativeModule?.setBalanceBlockedApps?.(packages);
}

export async function setBalanceBudgets(budgets: BalanceBudget[]) {
  await nativeModule?.setBalanceBudgets?.(JSON.stringify(budgets));
}

export async function setLocationZones(zones: LocationZone[]) {
  await nativeModule?.setLocationZones?.(JSON.stringify(zones));
}

export async function requestRuleNotifications() {
  if (Platform.OS === "android" && Number(Platform.Version) >= 33) {
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  }
}

export async function clearSyncedRules() {
  await setBalanceBudgets([]);
  await setBalanceBlockedApps([]);
  await setRuleBlockedApps([]);
  await setLocationZones([]);
}
export async function prepareBalanceUsage(scope: string, appIds: string[]): Promise<BalanceUsage[] | null> {
  return (await nativeModule?.prepareBalanceUsage?.(scope, appIds)) ?? null;
}
export async function ackBalanceUsage(scope: string, eventId: string): Promise<void> {
  await nativeModule?.ackBalanceUsage?.(scope, eventId);
}

export async function isBlockingEnabled(): Promise<boolean> {
  return (await nativeModule?.isBlockingEnabled()) ?? false;
}

export async function setBlockingEnabled(enabled: boolean): Promise<void> {
  await nativeModule?.setBlockingEnabled(enabled);
}

export function isUsageSupported(): boolean {
  return typeof nativeModule?.getTodayUsage === "function";
}

export async function getTodayUsage(): Promise<AppUsage[] | null> {
  return (await nativeModule?.getTodayUsage?.()) ?? null;
}

export async function openUsageAccessSettings(): Promise<void> {
  await nativeModule?.openUsageAccessSettings?.();
}
