import { useState } from "react";
import { Text, View } from "react-native";

import { Action, Choice, LoadError, Loading, Panel, ScreenScroll, Section, useUiStyles } from "@/components/ui";
import { getGroups, type Group } from "@/features/api";
import { GroupDetails } from "@/features/groups/GroupDetails";
import { GroupProfileForm, JoinGroupForm } from "@/features/groups/GroupForms";
import { useScreenData } from "@/hooks/useScreenData";

type ActiveForm = "create" | "join" | null;

export function GroupsScreen({ invite }: { invite?: string }) {
  const ui = useUiStyles();
  const { state, refresh, refreshing } = useScreenData(getGroups);
  const [selectedId, setSelectedId] = useState<string>();
  const [activeForm, setActiveForm] = useState<ActiveForm>(invite ? "join" : null);

  const groups = state.status === "ready" ? state.data : [];
  const selectedGroup = groups.find((group) => group.id === selectedId) ?? groups[0];

  function handleGroupAcquired(group?: Group) {
    setActiveForm(null);
    if (group) setSelectedId(group.id);
    refresh();
  }

  return (
    <ScreenScroll refreshing={refreshing} onRefresh={refresh}>
      <Panel>
        <Text accessibilityRole="header" style={ui.title}>
          Your groups
        </Text>
        <Text style={ui.meta}>Create a group with friends or join an existing one using an invite link.</Text>
        <View style={ui.choices}>
          <Action
            label="Create group"
            variant={activeForm === "create" ? "secondary" : "primary"}
            onPress={() => setActiveForm(activeForm === "create" ? null : "create")}
          />
          <Action
            label="Join with link"
            variant={activeForm === "join" ? "primary" : "secondary"}
            onPress={() => setActiveForm(activeForm === "join" ? null : "join")}
          />
        </View>
      </Panel>

      {activeForm === "create" && (
        <GroupProfileForm onSaved={handleGroupAcquired} onCancel={() => setActiveForm(null)} />
      )}
      {activeForm === "join" && (
        <JoinGroupForm initialInvite={invite} onJoined={handleGroupAcquired} onCancel={() => setActiveForm(null)} />
      )}

      {state.status === "loading" && <Loading label="Loading groups…" />}
      {state.status === "error" && <LoadError message="Could not load groups." retry={refresh} />}
      {state.status === "ready" && groups.length === 0 && activeForm === null && (
        <Text style={ui.meta}>You have no groups yet. Create one or join with an invite link.</Text>
      )}

      {groups.length > 0 && (
        <Section title="Select a group">
          <View style={ui.choices}>
            {groups.map((group) => (
              <Choice
                key={group.id}
                label={group.name}
                selected={group.id === selectedGroup?.id}
                onPress={() => setSelectedId(group.id)}
              />
            ))}
          </View>
        </Section>
      )}

      {selectedGroup && <GroupDetails key={selectedGroup.id} group={selectedGroup} onGroupUpdated={refresh} />}
    </ScreenScroll>
  );
}
