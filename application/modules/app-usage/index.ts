import { requireOptionalNativeModule } from "expo";

export type AppUsage = {
  packageName: string;
  appName: string;
  totalTimeMs: number;
};

export type UsageSession = {
  packageName: string;
  startMs: number;
  endMs: number;
};

type AppUsageModule = {
  hasPermission(): Promise<boolean>;
  openPermissionSettings(): void;
  getTodayUsage(): Promise<AppUsage[]>;
  getUsageSessions(sinceMs: number): Promise<UsageSession[]>;
};

// Android only: null on iOS and web.
export default requireOptionalNativeModule<AppUsageModule>("AppUsage");
