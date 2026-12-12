import { Text } from "react-native";

import { LoadError, Loading, Panel, PermissionCard, Section, useUiStyles } from "@/components/ui";
import { useScreenData } from "@/hooks/useScreenData";

import { getTodayUsage, isUsageSupported, openUsageAccessSettings } from "../../../modules/app-blocker";
import { UsageList, UsageSummary } from "./usageView";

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
    return <Loading label="Használati adatok betöltése…" />;
  }
  if (state.status === "error") {
    return <LoadError message="A mai használati adatok betöltése nem sikerült." retry={refresh} />;
  }
  const { data } = state;
  if (data.status === "unavailable") {
    return (
      <Panel>
        <Text style={ui.title}>Mai alkalmazáshasználat</Text>
        <Text style={ui.meta}>Az eszközhasználat a Jelen androidos fejlesztői buildjében érhető el.</Text>
      </Panel>
    );
  }
  if (data.status === "permission") {
    return (
      <PermissionCard
        title="Mai alkalmazáshasználat"
        description="A statisztikához engedélyezd a Jelen hozzáférését az alkalmazáshasználati adatokhoz az Android beállításaiban."
        actionLabel="Használati hozzáférés"
        openSettings={openUsageAccessSettings}
      />
    );
  }
  return (
    <>
      <UsageSummary title="Mai összesítés" seconds={data.total} caption="Alkalmazáshasználat ezen az eszközön" />
      {showApps && (
        <Section title="Használat apponként">
          <UsageList apps={data.apps} total={data.total} />
        </Section>
      )}
    </>
  );
}
