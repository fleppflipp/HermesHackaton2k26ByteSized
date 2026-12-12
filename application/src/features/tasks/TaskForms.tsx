import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";

import { Action, Loading, Panel, useUiStyles } from "@/components/ui";
import { createTask, type Task } from "./tasksApi";

export function useTaskAction(refresh: () => void) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  async function run(label: string, work: () => Promise<unknown>) {
    if (busy) return;
    setError("");
    setBusy(label);
    try {
      await work();
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy("");
    }
  }
  const ui = useUiStyles();
  const feedback = busy ? (
    <Loading label={busy} />
  ) : error ? (
    <Text accessibilityRole="alert" style={[ui.body, ui.error]}>
      {error}
    </Text>
  ) : null;
  return { busy, run, feedback, clearError: () => setError("") };
}

export function Field({
  label,
  value,
  change,
  numeric = false,
  maxLength = 6,
}: {
  label: string;
  value: string;
  change: (v: string) => void;
  numeric?: boolean;
  maxLength?: number;
}) {
  const ui = useUiStyles();
  return (
    <View style={ui.section}>
      <Text style={ui.meta}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        style={ui.input}
        value={value}
        onChangeText={(v) => change(numeric ? v.replace(/\D/g, "") : v)}
        keyboardType={numeric ? "number-pad" : "default"}
        maxLength={maxLength}
        multiline={maxLength > 100}
      />
    </View>
  );
}

export function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const ui = useUiStyles();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => [ui.choice, selected && ui.chosen, pressed && ui.pressed]}
    >
      <Text style={[ui.body, selected && ui.accent]}>
        {selected ? "✓ " : ""}
        {label}
      </Text>
    </Pressable>
  );
}

type FormProps = { path: string; refresh: () => void };
export function NewTask({ path, refresh, others }: { others: number } & FormProps) {
  const ui = useUiStyles();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [reward, setReward] = useState("15");
  const [steps, setSteps] = useState("");
  const [votes, setVotes] = useState("0");
  const [cadence, setCadence] = useState<Task["cadence"]>("once");
  const { run, busy, feedback } = useTaskAction(refresh);
  if (!open) return <Action label="Add task" onPress={() => setOpen(true)} />;
  async function save() {
    if (!title.trim() || !description.trim()) throw new Error("Enter a title and what the proof should show.");
    if (!reward || Number(reward) > 1440) throw new Error("Enter a reward between 0 and 1,440 minutes.");
    if (steps && (Number(steps) < 1 || Number(steps) > 100000))
      throw new Error("Enter a step target between 1 and 100,000.");
    if (Number(votes) > others) throw new Error("Choose up to " + others + " other members.");
    await createTask(path, {
      title,
      description,
      cadence,
      rewardMinutes: Number(reward),
      minMemberApprovals: Number(votes),
      minSteps: steps ? Number(steps) : undefined,
    });
    setTitle("");
    setDescription("");
    setSteps("");
    setVotes("0");
    setOpen(false);
  }
  return (
    <Panel>
      <Text style={ui.title}>New task</Text>
      <Field label="Task name" value={title} change={setTitle} maxLength={100} />
      <Field label="What should the proof show?" value={description} change={setDescription} maxLength={500} />
      <View style={ui.choices}>
        <Choice label="Once" selected={cadence === "once"} onPress={() => setCadence("once")} />
        <Choice label="Daily (UTC)" selected={cadence === "daily"} onPress={() => setCadence("daily")} />
      </View>
      <Field label="Screen time reward (minutes)" numeric value={reward} change={setReward} />
      <Field label="Step target (optional)" numeric value={steps} change={setSteps} />
      {others > 0 && (
        <Field label={"Member approvals after review (0–" + others + ")"} numeric value={votes} change={setVotes} />
      )}
      {feedback}
      {!busy && (
        <View style={ui.choices}>
          <Action label="Create task" onPress={() => void run("Creating task…", save)} />
          <Action secondary label="Cancel" onPress={() => setOpen(false)} />
        </View>
      )}
    </Panel>
  );
}
