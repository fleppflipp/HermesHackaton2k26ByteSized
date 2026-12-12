import { useCallback, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { LoadError, Loading, Panel, ScreenScroll, Section, useUiStyles } from "@/components/ui";
import { useScreenData } from "@/hooks/useScreenData";

import { getGroups, isApiConfigured, type Group } from "../api";
import { getTodayGroupUsage } from "./groupUsageApi";
import { formatDuration, MemberUsage, UsageSummary } from "./usageView";

function GroupDetails({ group }: { group: Group }) {
  const ui = useUiStyles();
  const load = useCallback((signal: AbortSignal) => getTodayGroupUsage(group.id, signal), [group]);
  const { state, refresh } = useScreenData(load);

  if (state.status === "loading") {
    return <Loading label="Loading group statistics…" />;
  }
  if (state.status === "error") {
    return <LoadError message="Could not load group statistics." retry={refresh} />;
  }
  const { total, members, locationLogs, balanceLogs } = state.data;
  return (
    <>
      <UsageSummary title={`${group.name} · Today`} seconds={total} caption="Logged app usage" />
      <Section title="Usage by member">
        {members.map(({ id, ...member }) => (
          <MemberUsage key={id} {...member} />
        ))}
      </Section>
      <Section title="Usage logged by location">
        {locationLogs.length === 0 && <Text style={ui.meta}>No usage logged by location today.</Text>}
        {locationLogs.map((entry) => (
          <View key={entry.id} style={ui.row}>
            <View style={ui.rowCopy}>
              <Text style={ui.label}>{entry.title}</Text>
              <Text style={ui.meta}>
                {entry.member} · {entry.app}
              </Text>
            </View>
            <Text style={ui.meta}>{formatDuration(entry.seconds)}</Text>
          </View>
        ))}
      </Section>
      <Section title="Usage logged after balance ran out">
        {balanceLogs.length === 0 && <Text style={ui.meta}>No balance-exceeded usage logged today.</Text>}
        {balanceLogs.map((entry) => (
          <View key={entry.id} style={ui.row}>
            <View style={ui.rowCopy}>
              <Text style={ui.label}>{entry.member}</Text>
              <Text style={ui.meta}>{entry.app}</Text>
            </View>
            <Text style={ui.meta}>{formatDuration(entry.seconds)}</Text>
          </View>
        ))}
      </Section>
    </>
  );
}

function ConfiguredGroupUsage() {
  const ui = useUiStyles();
  const { state, refresh, refreshing } = useScreenData(getGroups);
  const [selectedId, setSelectedId] = useState<string>();
  const groups = state.status === "ready" ? state.data : [];
  const group = groups.find(({ id }) => id === selectedId) ?? groups[0];

  return (
    <ScreenScroll refreshing={refreshing} onRefresh={refresh}>
      {state.status === "loading" && <Loading label="Loading groups…" />}
      {state.status === "error" && <LoadError message="Could not load groups." retry={refresh} />}
      {state.status === "ready" && !group && <Text style={ui.meta}>You have no groups yet.</Text>}
      {groups.length > 1 && (
        <Section title="Select a group">
          {groups.map(({ id, name }) => (
            <Pressable
              key={id}
              accessibilityRole="radio"
              accessibilityLabel={name}
              accessibilityState={{ checked: id === group?.id }}
              style={({ pressed }) => [ui.row, pressed && ui.pressed]}
              onPress={() => setSelectedId(id)}
            >
              <View style={ui.rowCopy}>
                <Text style={[ui.label, id === group?.id && ui.accent]}>{name}</Text>
              </View>
              {id === group?.id && <Text style={ui.accent}>✓</Text>}
            </Pressable>
          ))}
        </Section>
      )}
      {group && <GroupDetails key={group.id} group={group} />}
    </ScreenScroll>
  );
}

export function GroupUsage() {
  const ui = useUiStyles();
  if (isApiConfigured) {
    return <ConfiguredGroupUsage />;
  }
  return (
    <ScreenScroll>
      <Panel>
        <Text style={ui.title}>Group statistics</Text>
        <Text style={ui.meta}>Connect the development API and a test profile to view group statistics.</Text>
      </Panel>
    </ScreenScroll>
  );
}
