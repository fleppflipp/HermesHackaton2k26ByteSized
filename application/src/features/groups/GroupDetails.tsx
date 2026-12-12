import { useCallback, useState } from "react";
import { Text, View } from "react-native";

import { Action, LoadError, Loading, Panel, Section, useUiStyles } from "@/components/ui";
import { userId, type Group } from "@/features/api";
import { useScreenData } from "@/hooks/useScreenData";
import { GroupProfileForm, InvitePanel } from "./GroupForms";
import { getGroupDetails } from "./groupsApi";

export function GroupDetails({ group, onGroupUpdated }: { group: Group; onGroupUpdated: () => void }) {
  const ui = useUiStyles();
  const [editing, setEditing] = useState(false);
  const load = useCallback((signal: AbortSignal) => getGroupDetails(group.id, signal), [group.id]);
  const { state, refresh } = useScreenData(load);

  if (state.status === "loading") {
    return <Loading label="Loading group details…" />;
  }
  if (state.status === "error") {
    return <LoadError message="Could not load group details." retry={refresh} />;
  }

  const details = state.data;
  const isOwner = details.role === "owner";

  return (
    <>
      {editing ? (
        <GroupProfileForm
          groupId={details.id}
          initial={{ name: details.name, description: details.description }}
          onCancel={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            refresh();
            onGroupUpdated();
          }}
        />
      ) : (
        <Panel>
          <Text accessibilityRole="header" style={ui.title}>
            {details.name}
          </Text>
          {details.description ? (
            <Text style={ui.body}>{details.description}</Text>
          ) : (
            <Text style={ui.meta}>No description</Text>
          )}
          <Text style={ui.meta}>
            {details.memberCount} {details.memberCount === 1 ? "member" : "members"} · {isOwner ? "Owner" : "Member"}
          </Text>
          {isOwner && <Action label="Edit group" variant="secondary" onPress={() => setEditing(true)} />}
        </Panel>
      )}

      {isOwner && <InvitePanel groupId={details.id} groupName={details.name} />}

      <Section title={`Members · ${details.members.length}`}>
        {details.members.map((member) => {
          const isMe = member.userId === userId;
          const displayName = member.profile?.displayName ?? "Member";
          return (
            <View key={member.userId} style={ui.row}>
              <View style={ui.rowCopy}>
                <Text style={ui.label}>
                  {displayName}
                  {isMe ? " (You)" : ""}
                </Text>
                <Text style={ui.meta}>
                  {member.role === "owner" ? "Owner" : "Member"} · Joined{" "}
                  {new Date(member.joinedAt).toLocaleDateString()}
                </Text>
              </View>
            </View>
          );
        })}
      </Section>
    </>
  );
}
