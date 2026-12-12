import { useCallback, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { LoadError, Loading, Panel, ScreenScroll, Section, useUiStyles } from "@/components/ui";
import { useScreenData } from "@/hooks/useScreenData";

import { getGroups, getTodayGroupUsage, isGroupUsageConfigured, type Group } from "./groupUsageApi";
import { formatDuration, MemberUsage, UsageSummary } from "./usageView";

function GroupDetails({ group }: { group: Group }) {
  const ui = useUiStyles();
  const load = useCallback((signal: AbortSignal) => getTodayGroupUsage(group.id, signal), [group]);
  const { state, refresh } = useScreenData(load);

  if (state.status === "loading") {
    return <Loading label="Csoportstatisztika betöltése…" />;
  }
  if (state.status === "error") {
    return <LoadError message="A csoportstatisztika betöltése nem sikerült." retry={refresh} />;
  }
  const { total, members, locationLogs } = state.data;
  return (
    <>
      <UsageSummary title={`${group.name} · Ma`} seconds={total} caption="Naplózott alkalmazáshasználat" />
      <Section title="Használat tagonként">
        {members.map(({ id, ...member }) => (
          <MemberUsage key={id} {...member} />
        ))}
      </Section>
      <Section title="Helyszínen naplózott használat">
        {locationLogs.length === 0 && <Text style={ui.meta}>Ma nincs helyszíni bejegyzés.</Text>}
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
      {state.status === "loading" && <Loading label="Csoportok betöltése…" />}
      {state.status === "error" && <LoadError message="A csoportok betöltése nem sikerült." retry={refresh} />}
      {state.status === "ready" && !group && <Text style={ui.meta}>Még nincs csoportod.</Text>}
      {groups.length > 1 && (
        <Section title="Csoport kiválasztása">
          {groups.map(({ id, name }) => (
            <Pressable
              key={id}
              accessibilityRole="radio"
              accessibilityState={{ checked: id === group?.id }}
              style={({ pressed }) => [ui.row, pressed && ui.pressed]}
              onPress={() => setSelectedId(id)}
            >
              <Text style={[ui.label, id === group?.id && ui.accent]}>{name}</Text>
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
  if (isGroupUsageConfigured) {
    return <ConfiguredGroupUsage />;
  }
  return (
    <ScreenScroll>
      <Panel>
        <Text style={ui.title}>Csoportstatisztika</Text>
        <Text style={ui.meta}>A megjelenítéshez csatlakoztasd a fejlesztői API-t és a tesztprofilt.</Text>
      </Panel>
    </ScreenScroll>
  );
}
