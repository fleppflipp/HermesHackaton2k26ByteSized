import { useCallback, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { LoadError, Loading, ScreenScroll, Section, useUiStyles } from "@/components/ui";
import { useScreenData } from "@/hooks/useScreenData";

import { getGroups, type Group } from "../api";
import { getTodayGroupUsage } from "./groupUsageApi";
import { formatDuration, Leaderboard, MemberDetails, UsageSummary } from "./usageView";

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
  const { total, members, pendingLogs } = state.data;
  const hasBalance = members.some(({ balanceSeconds }) => balanceSeconds !== undefined);
  return (
    <>
      <UsageSummary title={`${group.name} · Today`} seconds={total} caption="Logged app usage" />
      <Leaderboard
        caption={hasBalance ? "Ranked by current screen time balance" : "Ranked by screen time used today"}
        members={members.map(
          ({ id, name, total: usedSeconds, balanceSeconds, locationLogs, balanceLogs, ...stats }) => ({
            id,
            name,
            seconds: balanceSeconds ?? usedSeconds,
            details: (
              <MemberDetails
                {...stats}
                total={usedSeconds}
                balanceSeconds={balanceSeconds}
                logs={[
                  ...locationLogs.map(({ id: logId, title, app, seconds }) => ({
                    id: `location/${logId}`,
                    label: title,
                    detail: `${app} · at a location rule`,
                    seconds,
                  })),
                  ...balanceLogs.map(({ id: logId, app, seconds }) => ({
                    id: `balance/${logId}`,
                    label: app,
                    detail: "Used beyond the balance",
                    seconds,
                  })),
                ]}
              />
            ),
          }),
        )}
      />
      {pendingLogs.length > 0 && (
        <Section title="Usage while tasks were pending">
          {pendingLogs.map((entry) => (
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
      )}
    </>
  );
}

export function GroupUsage({ initialGroupId }: { initialGroupId?: string }) {
  const ui = useUiStyles();
  const { state, refresh, refreshing } = useScreenData(getGroups);
  const [selectedId, setSelectedId] = useState<string | undefined>(initialGroupId);
  const groups = state.status === "ready" ? state.data : [];
  const group = selectedId ? groups.find(({ id }) => id === selectedId) : groups[0];

  return (
    <ScreenScroll refreshing={refreshing} onRefresh={refresh}>
      {state.status === "loading" && <Loading label="Loading groups…" />}
      {state.status === "error" && <LoadError message="Could not load groups." retry={refresh} />}
      {state.status === "ready" && !group && (
        <Text style={ui.meta}>{selectedId ? "This group is no longer available." : "You have no groups yet."}</Text>
      )}
      {groups.length > 1 || (groups.length === 1 && !group) ? (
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
      ) : null}
      {group && <GroupDetails key={group.id} group={group} />}
    </ScreenScroll>
  );
}
