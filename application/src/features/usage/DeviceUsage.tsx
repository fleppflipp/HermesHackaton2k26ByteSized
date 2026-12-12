import { Text, View } from "react-native";

import { LoadError, Loading, Panel, PermissionCard, Section, useUiStyles } from "@/components/ui";
import { useScreenData } from "@/hooks/useScreenData";

import { getTodayUsage, isUsageSupported, openUsageAccessSettings } from "../../../modules/app-blocker";
import { formatDuration, UsageList, UsageSummary } from "./usageView";

async function loadDeviceUsage() {
  if (!isUsageSupported()) {
    return { status: "unavailable" } as const;
  }
  const apps = await getTodayUsage();
  if (apps === null) {
    return { status: "permission" } as const;
  }
  return {
    status: "usage",
    apps: apps.map(({ packageName, appName, durationSeconds }) => ({
      id: packageName,
      label: appName,
      durationSeconds,
    })),
    total: apps.reduce((sum, app) => sum + app.durationSeconds, 0),
  } as const;
}

export function useDeviceUsage() {
  return useScreenData(loadDeviceUsage);
}

export function DeviceUsage({
  usage,
  showApps = false,
}: {
  usage: ReturnType<typeof useDeviceUsage>;
  showApps?: boolean;
}) {
  const ui = useUiStyles();
  const { state, refresh } = usage;
  if (state.status === "loading") {
    return <Loading label="Loading usage data…" />;
  }
  if (state.status === "error") {
    return <LoadError message="Could not load today's usage data." retry={refresh} />;
  }
  const { data } = state;
  if (data.status === "unavailable") {
    return (
      <Panel>
        <Text style={ui.title}>Today&apos;s app usage</Text>
        <Text style={ui.meta}>Device usage is available in the Prezent Android development build.</Text>
      </Panel>
    );
  }
  if (data.status === "permission") {
    return (
      <PermissionCard
        title="See your app usage"
        description="Allow Prezent to read app usage in Android settings."
        actionLabel="Open usage settings"
        openSettings={openUsageAccessSettings}
      />
    );
  }
  if (!showApps) {
    return (
      <Panel>
        <View style={ui.inlineSummary}>
          <View style={ui.rowCopy}>
            <Text accessibilityRole="header" style={ui.title}>
              Used today
            </Text>
            <Text style={ui.meta}>On this device</Text>
          </View>
          <Text style={ui.title}>{formatDuration(data.total)}</Text>
        </View>
      </Panel>
    );
  }
  return (
    <>
      <UsageSummary title="Used today" seconds={data.total} caption="On this device" />
      <Section title="Usage by app">
        <UsageList apps={data.apps} total={data.total} />
      </Section>
    </>
  );
}
