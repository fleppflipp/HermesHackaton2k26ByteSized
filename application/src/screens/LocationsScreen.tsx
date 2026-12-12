import { useEffect, useState } from "react";
import { Switch, Text, View } from "react-native";

import { LocationMap } from "@/components/LocationMap";
import { LoadError, Loading, Panel, ScreenScroll, Section, useUiStyles } from "@/components/ui";
import { getGroups, isApiConfigured } from "@/features/api";
import { getGroupLocations, shareLocation, stopSharingLocation } from "@/features/usage/groupUsageApi";
import { useLocation } from "@/hooks/useLocation";
import { useScreenData } from "@/hooks/useScreenData";
import { useTheme } from "@/theme/useTheme";

import modules from "./LocationsScreen.module.css";

// The backend forgets a shared location after 90 seconds without an update.
const syncIntervalMs = 30_000;

async function loadGroupLocations(signal: AbortSignal) {
  const groups = await getGroups(signal);
  return Promise.all(groups.map(async (group) => ({ group, members: await getGroupLocations(group.id, signal) })));
}

function ConfiguredLocations() {
  const ui = useUiStyles();
  const styles = modules[useTheme()];
  const [sharing, setSharing] = useState(true);
  const [syncFailed, setSyncFailed] = useState(false);
  const { position, error } = useLocation(sharing);
  const { state, refresh, refreshing } = useScreenData(loadGroupLocations);
  const groupIds = state.status === "ready" ? state.data.map(({ group }) => group.id) : [];
  const groupKey = groupIds.join(",");

  useEffect(() => {
    const timer = setInterval(refresh, syncIntervalMs);
    return () => clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    if (!sharing || !position || !groupKey) return;
    const ids = groupKey.split(",");
    const send = () =>
      Promise.all(ids.map((id) => shareLocation(id, position))).then(
        () => setSyncFailed(false),
        () => setSyncFailed(true),
      );
    void send().then(refresh);
    const timer = setInterval(() => void send(), syncIntervalMs);
    return () => clearInterval(timer);
  }, [groupKey, position, sharing, refresh]);

  function toggleSharing(on: boolean) {
    setSharing(on);
    if (on) return;
    Promise.all(groupIds.map(stopSharingLocation)).then(
      () => {
        setSyncFailed(false);
        refresh();
      },
      () => setSyncFailed(true),
    );
  }

  return (
    <ScreenScroll refreshing={refreshing} onRefresh={refresh}>
      <Panel>
        <View style={styles.controlRow}>
          <View style={ui.rowCopy}>
            <Text accessibilityRole="header" style={ui.title}>
              Share my location
            </Text>
            {sharing && error ? (
              <Text accessibilityRole="alert" style={[ui.meta, ui.error]}>
                {error}
              </Text>
            ) : (
              <Text style={ui.meta}>
                {!sharing
                  ? "Off · Your groups can't see where you are"
                  : position
                    ? "On · Your groups can see where you are"
                    : "Finding your location…"}
              </Text>
            )}
          </View>
          <Switch
            accessibilityLabel="Share my location"
            value={sharing}
            trackColor={{ false: styles.switchOff.backgroundColor, true: styles.switchOn.backgroundColor }}
            onValueChange={toggleSharing}
          />
        </View>
        {syncFailed && (
          <Text accessibilityRole="alert" style={[ui.meta, ui.error]}>
            Could not update your location for your groups.
          </Text>
        )}
      </Panel>

      {state.status === "loading" && <Loading label="Loading group locations…" />}
      {state.status === "error" && <LoadError message="Could not load group locations." retry={refresh} />}
      {state.status === "ready" && state.data.length === 0 && <Text style={ui.meta}>You have no groups yet.</Text>}
      {state.status === "ready" &&
        state.data.map(({ group, members }) => (
          <Section key={group.id} title={group.name}>
            {members.length === 0 ? (
              <Text style={ui.meta}>No one is sharing their location.</Text>
            ) : (
              <LocationMap markers={members.map(({ name, position, self }) => ({ label: name, position, self }))} />
            )}
            {members.map(({ id, name, updatedAt }) => (
              <View key={id} style={ui.row}>
                <Text style={ui.label}>{name}</Text>
                <Text style={ui.meta}>
                  Updated {updatedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </Text>
              </View>
            ))}
          </Section>
        ))}
    </ScreenScroll>
  );
}

export function LocationsScreen() {
  const ui = useUiStyles();
  if (isApiConfigured) {
    return <ConfiguredLocations />;
  }
  return (
    <ScreenScroll>
      <Panel>
        <Text style={ui.title}>Group locations</Text>
        <Text style={ui.meta}>Connect the development API and a test profile to see group locations.</Text>
      </Panel>
    </ScreenScroll>
  );
}
