import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo-modules-core";

export interface InstalledApp {
  packageName: string;
  appName: string;
}

interface AppBlockerNativeModule {
  isAccessibilityServiceEnabled(): Promise<boolean>;
  openAccessibilitySettings(): Promise<void>;
  getInstalledApps(): Promise<InstalledApp[]>;
  getBlockedApps(): Promise<string[]>;
  setBlockedApps(packages: string[]): Promise<void>;
  setRuleBlockedApps(packages: string[]): Promise<void>;
  isBlockingEnabled(): Promise<boolean>;
  setBlockingEnabled(enabled: boolean): Promise<void>;
}

const nativeModule =
  Platform.OS === "android"
    ? requireOptionalNativeModule<AppBlockerNativeModule>("AppBlocker")
    : null;

export function isSupported(): boolean {
  return nativeModule !== null;
}

export async function isAccessibilityServiceEnabled(): Promise<boolean> {
  if (!nativeModule) return false;
  return nativeModule.isAccessibilityServiceEnabled();
}

export async function openAccessibilitySettings(): Promise<void> {
  if (!nativeModule) return;
  return nativeModule.openAccessibilitySettings();
}

export async function getInstalledApps(): Promise<InstalledApp[]> {
  if (!nativeModule) return [];
  return nativeModule.getInstalledApps();
}

export async function getBlockedApps(): Promise<string[]> {
  if (!nativeModule) return [];
  return nativeModule.getBlockedApps();
}

export async function setBlockedApps(packages: string[]): Promise<void> {
  if (!nativeModule) return;
  return nativeModule.setBlockedApps(packages);
}

/** Replaces the apps blocked by group rules; kept separate from the manual list. */
export async function setRuleBlockedApps(packages: string[]): Promise<void> {
  if (!nativeModule) return;
  return nativeModule.setRuleBlockedApps(packages);
}

export async function isBlockingEnabled(): Promise<boolean> {
  if (!nativeModule) return false;
  return nativeModule.isBlockingEnabled();
}

export async function setBlockingEnabled(enabled: boolean): Promise<void> {
  if (!nativeModule) return;
  return nativeModule.setBlockingEnabled(enabled);
}
