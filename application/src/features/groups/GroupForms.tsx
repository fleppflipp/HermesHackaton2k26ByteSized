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

export function JoinGroupForm({
  initialInvite,
  onJoined,
  onCancel,
}: {
  initialInvite?: string;
  onJoined: (group: Group) => void;
  onCancel: () => void;
}) {
  const ui = useUiStyles();
  const [invite, setInvite] = useState(initialInvite ?? "");
  const { busy, error, run } = useAsyncAction();

  async function submit() {
    const joined = await joinGroup(invite);
    onJoined(joined);
  }

  return (
    <Panel>
      <Text accessibilityRole="header" style={ui.title}>
        Join a group
      </Text>
      {initialInvite ? (
        <Text style={ui.meta}>You opened an invite link. Join the group to start earning screen time together.</Text>
      ) : (
        <TextField
          label="Invite link"
          placeholder="Paste the invite link"
          value={invite}
          onChangeText={setInvite}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          maxLength={512}
        />
      )}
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

  async function shareLink() {
    if (!invite) return;
    await Share.share({ message: `Join my Prezent group "${groupName}":\n${invite.url}` });
  }

  return (
    <Panel>
      <Text accessibilityRole="header" style={ui.title}>
        Invites
      </Text>
      <Text style={ui.meta}>
        Share a link that opens Prezent and lets friends join. It works for 24 hours, and creating a new link turns off
        the previous one.
      </Text>
      {invite && (
        <>
          <View style={ui.tokenBox}>
            <Text selectable style={ui.body}>
              {invite.url}
            </Text>
          </View>
          <Text style={ui.meta}>Expires {new Date(invite.expiresAt).toLocaleString()}</Text>
        </>
      )}
      {revoked && !invite && <Text style={ui.meta}>The invite link no longer works.</Text>}
      <ActionFeedback busy={busy} error={error} />
      {!busy && (
        <View style={ui.choices}>
          <Action
            label={invite ? "New link" : "Create invite link"}
            onPress={() => void run("Generating invite…", generate)}
          />
          {invite && (
            <Action label="Share link" variant="secondary" onPress={() => void run("Sharing invite…", shareLink)} />
          )}
          <Action label="Turn off link" variant="danger" onPress={() => void run("Turning off invite…", revoke)} />
        </View>
      )}
    </Panel>
  );
}
