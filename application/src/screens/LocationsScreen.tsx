import {
  getBackgroundPermissionsAsync,
  requestBackgroundPermissionsAsync,
  requestForegroundPermissionsAsync,
} from "expo-location";
import { useEffect, useState } from "react";
import { Platform, Switch, Text, View } from "react-native";

import { Choice, LoadError, Loading, Panel, PermissionCard, ScreenScroll, Section, useUiStyles } from "@/components/ui";
import { getGroups } from "@/features/api";
import { LocationRules } from "@/features/groups/LocationRules";
import { getGroupLocations, shareLocation, stopSharingLocation } from "@/features/usage/groupUsageApi";
import { useLocation } from "@/hooks/useLocation";
import { useScreenData } from "@/hooks/useScreenData";
import { startBackgroundSync } from "@/sync/backgroundLocation";
import { useTheme } from "@/theme/useTheme";
import { syncOnce } from "@/sync/ruleSync";
import { isAccessibilityServiceEnabled, openAccessibilitySettings } from "../../modules/app-blocker";

import modules from "./LocationsScreen.module.css";

// The backend forgets a shared location after 90 seconds without an update.
const syncIntervalMs = 30_000;

async function loadGroupLocations(signal: AbortSignal) {
  const groups = await getGroups(signal);
  return Promise.all(groups.map(async (group) => ({ group, members: await getGroupLocations(group.id, signal) })));
}

export function LocationsScreen() {
  const ui = useUiStyles();
  const styles = modules[useTheme()];
  const [sharing, setSharing] = useState(true);
  const [syncFailed, setSyncFailed] = useState(false);
  const [selectedGroupId, setSelectedGroupId] = useState<string>();
  const { position, error } = useLocation(sharing);
  const { state, refresh, refreshing } = useScreenData(loadGroupLocations);
  const { state: accessibility } = useScreenData(isAccessibilityServiceEnabled);
  const { state: backgroundPermission, refresh: refreshBackgroundPermission } =
    useScreenData(getBackgroundPermissionsAsync);
  const groups = state.status === "loading" ? [] : (state.data ?? []);
  const selected = groups.find(({ group }) => group.id === selectedGroupId) ?? groups[0];
  const groupIds = groups.map(({ group }) => group.id);
  const groupKey = groupIds.join(",");

  useEffect(() => {
    if (!position) return;
    void syncOnce(position);
    const timer = setInterval(() => void syncOnce(position), syncIntervalMs);
    return () => clearInterval(timer);
  }, [position]);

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
      {accessibility.status === "ready" && !accessibility.data && (
        <PermissionCard
          title="Enable app blocking"
          description="Allow Prezent App Blocker in Android Accessibility so location rules can block apps."
          actionLabel="Open Accessibility settings"
          openSettings={openAccessibilitySettings}
        />
      )}
      {Platform.OS !== "web" && backgroundPermission.status === "ready" && !backgroundPermission.data.granted && (
        <PermissionCard
          title="Enable background location"
          description="Allow Prezent to check location rules while the app is closed."
          actionLabel="Allow background location"
          openSettings={async () => {
            if (!(await requestForegroundPermissionsAsync()).granted) return;
            if ((await requestBackgroundPermissionsAsync()).granted) await startBackgroundSync();
            refreshBackgroundPermission();
          }}
        />
      )}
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
      {groups.length > 0 && (
        <Section title="Select a group">
          {groups.map(({ group }) => (
            <Choice
              key={group.id}
              label={group.name}
              selected={group.id === selected?.group.id}
              onPress={() => setSelectedGroupId(group.id)}
            />
          ))}
        </Section>
      )}
      {selected && (
        <Section title={selected.group.name}>
          <LocationRules
            key={selected.group.id}
            groupId={selected.group.id}
            position={position}
            markers={selected.members.map(({ name, position, self }) => ({ label: name, position, self }))}
          />
          {selected.members.length === 0 && <Text style={ui.meta}>No one is sharing their location.</Text>}
          {selected.members.map(({ id, name, updatedAt }) => (
            <View key={id} style={ui.row}>
              <Text style={ui.label}>{name}</Text>
              <Text style={ui.meta}>
                Updated {updatedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              </Text>
            </View>
          ))}
        </Section>
      )}
    </ScreenScroll>
  );
}
