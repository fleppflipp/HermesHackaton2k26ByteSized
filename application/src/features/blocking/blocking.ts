import {
  getBlockedApps,
  getInstalledApps,
  isAccessibilityServiceEnabled,
  isBlockingEnabled,
} from "../../../modules/app-blocker";

export async function loadBlocking() {
  const [serviceEnabled, enabled, apps, blockedPackages] = await Promise.all([
    isAccessibilityServiceEnabled(),
    isBlockingEnabled(),
    getInstalledApps(),
    getBlockedApps(),
  ]);
  return { serviceEnabled, enabled, apps, blockedPackages: new Set(blockedPackages) };
}
