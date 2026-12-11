import { requireOptionalNativeModule } from "expo";

export type AppUsage = {
  packageName: string;
  appName: string;
  totalTimeMs: number;
};

type AppUsageModule = {
  hasPermission(): Promise<boolean>;
  openPermissionSettings(): void;
  getTodayUsage(): Promise<AppUsage[]>;
};

// Android only: null on iOS and web.
export default requireOptionalNativeModule<AppUsageModule>("AppUsage");
