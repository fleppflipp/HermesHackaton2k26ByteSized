import { useState } from "react";
import { Share, Text, View } from "react-native";

import { Action, ActionFeedback, Panel, TextField, useUiStyles } from "@/components/ui";
import { type Group } from "@/features/api";
import { useAsyncAction } from "@/hooks/useAsyncAction";
import { createGroup, createInvite, joinGroup, revokeInvite, updateGroup, type GroupInvite } from "./groupsApi";

export function GroupProfileForm({
  initial,
  groupId,
  onSaved,
  onCancel,
}: {
  initial?: { name: string; description: string };
  groupId?: string;
  onSaved: (group?: Group) => void;
  onCancel: () => void;
}) {
  const ui = useUiStyles();
  const isEditing = Boolean(groupId);
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const { busy, error, run } = useAsyncAction();

  async function save() {
    if (groupId) {
      await updateGroup(groupId, { name, description });
      onSaved();
    } else {
      const created = await createGroup({ name, description });
      onSaved(created);
    }
  }

  return (
    <Panel>
      <Text accessibilityRole="header" style={ui.title}>
        {isEditing ? "Edit group" : "Create group"}
      </Text>
      <TextField label="Group name" placeholder="e.g. Study squad" value={name} onChangeText={setName} maxLength={80} />
      <TextField
        label="Description (optional)"
        placeholder="What is this group working on?"
        value={description}
        onChangeText={setDescription}
        maxLength={500}
        multiline
      />
      <ActionFeedback busy={busy} error={error} />
      {!busy && (
        <View style={ui.choices}>
          <Action
            label={isEditing ? "Save changes" : "Create group"}
            onPress={() => void run(isEditing ? "Saving group…" : "Creating group…", save)}
          />
          <Action label="Cancel" variant="secondary" onPress={onCancel} />
        </View>
      )}
    </Panel>
  );
}

export function JoinGroupForm({ onJoined, onCancel }: { onJoined: (group: Group) => void; onCancel: () => void }) {
  const ui = useUiStyles();
  const [token, setToken] = useState("");
  const { busy, error, run } = useAsyncAction();

  async function submit() {
    const joined = await joinGroup(token);
    onJoined(joined);
  }

  return (
    <Panel>
      <Text accessibilityRole="header" style={ui.title}>
        Join a group
      </Text>
      <TextField
        label="Invite token"
        placeholder="Paste the 43-character invite token"
        value={token}
        onChangeText={setToken}
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={64}
      />
      <ActionFeedback busy={busy} error={error} />
      {!busy && (
        <View style={ui.choices}>
          <Action label="Join group" onPress={() => void run("Joining group…", submit)} />
          <Action label="Cancel" variant="secondary" onPress={onCancel} />
        </View>
      )}
    </Panel>
  );
}

export function InvitePanel({ groupId, groupName }: { groupId: string; groupName: string }) {
  const ui = useUiStyles();
  const [invite, setInvite] = useState<GroupInvite | null>(null);
  const [revoked, setRevoked] = useState(false);
  const { busy, error, run } = useAsyncAction();

  async function generate() {
    const next = await createInvite(groupId);
    setInvite(next);
    setRevoked(false);
  }

  async function revoke() {
    await revokeInvite(groupId);
    setInvite(null);
    setRevoked(true);
  }

  async function shareToken() {
    if (!invite) return;
    await Share.share({
      message: `Join my Jelen group "${groupName}" with this invite token:\n${invite.token}`,
    });
  }

  return (
    <Panel>
      <Text accessibilityRole="header" style={ui.title}>
        Invites
      </Text>
      <Text style={ui.meta}>
        Generate a reusable token valid for 24 hours. Creating a new token replaces the previous one.
      </Text>
      {invite && (
        <>
          <View style={ui.tokenBox}>
            <Text selectable style={ui.body}>
              {invite.token}
            </Text>
          </View>
          <Text style={ui.meta}>Expires {new Date(invite.expiresAt).toLocaleString()}</Text>
        </>
      )}
      {revoked && !invite && <Text style={ui.meta}>Active invite token revoked.</Text>}
      <ActionFeedback busy={busy} error={error} />
      {!busy && (
        <View style={ui.choices}>
          <Action
            label={invite ? "Replace token" : "Create invite"}
            onPress={() => void run("Generating invite…", generate)}
          />
          {invite && (
            <Action label="Share" variant="secondary" onPress={() => void run("Sharing invite…", shareToken)} />
          )}
          <Action label="Revoke invite" variant="danger" onPress={() => void run("Revoking invite…", revoke)} />
        </View>
      )}
    </Panel>
  );
}
