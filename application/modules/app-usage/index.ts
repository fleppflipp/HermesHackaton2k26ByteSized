import { requireOptionalNativeModule } from "expo";

export type UsageSession = {
  packageName: string;
  startMs: number;
  endMs: number;
};

type AppUsageModule = {
  hasPermission(): Promise<boolean>;
  getUsageSessions(sinceMs: number): Promise<UsageSession[]>;
};

// Android only: null on iOS and web.
export default requireOptionalNativeModule<AppUsageModule>("AppUsage");
