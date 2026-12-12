import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";

import { Action, Loading, Panel, useUiStyles } from "@/components/ui";
import {
  createTask,
  pickMedia,
  submit,
  uploadMedia,
  type Media,
  type Proof,
  type Selection,
  type Task,
} from "./tasksApi";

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
  return { busy, run, feedback };
}

function Field({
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

const media: Record<Media, string> = { screenshot: "Screenshot", video: "Video", screen_recording: "Screen recording" };

export function ProofForm({
  path,
  task,
  refresh,
  solo,
  rejected,
}: FormProps & { task: Task; solo: boolean; rejected: boolean }) {
  const ui = useUiStyles();
  const [open, setOpen] = useState(false);
  const [steps, setSteps] = useState("");
  const [selection, setSelection] = useState<Selection>();
  const [uploaded, setUploaded] = useState<Proof>();
  const { busy, feedback, run } = useTaskAction(refresh);
  const [pickError, setPickError] = useState("");
  if (!open) return <Action label={rejected ? "Try again" : "Add proof"} onPress={() => setOpen(true)} />;
  async function choose(type: Media) {
    setPickError("");
    try {
      const file = await pickMedia(type);
      if (file) {
        setSelection(file);
        setSteps("");
        setUploaded(undefined);
      }
    } catch (e) {
      setPickError(e instanceof Error ? e.message : "Could not open this file.");
    }
  }
  async function send() {
    if (selection) {
      const proof = uploaded ?? (await uploadMedia(path, selection));
      setUploaded(proof);
      await submit(path, task._id, proof);
    } else {
      if (!steps || !task.minSteps) throw new Error("Select a file or enter your step count.");
      await submit(path, task._id, { type: "step_count", stepCount: Number(steps) });
    }
    setOpen(false);
    setSelection(undefined);
    setSteps("");
    setUploaded(undefined);
  }
  if (busy) return feedback;
  return (
    <>
      <Text style={ui.meta}>
        AI reviews images and video frames. {solo ? "Your proof is private." : "Group members can view your proof."}
      </Text>
      <View style={ui.choices}>
        {(Object.keys(media) as Media[]).map((type) => (
          <Choice
            key={type}
            label={media[type]}
            selected={selection?.type === type}
            onPress={() => void choose(type)}
          />
        ))}
      </View>
      <Text style={ui.meta}>PNG, JPEG or WebP up to 10 MB · MP4 or MOV up to 100 MB, 1–60 seconds</Text>
      {selection && <Text style={ui.body}>{selection.asset.name}</Text>}
      {pickError && <Text style={[ui.body, ui.error]}>{pickError}</Text>}
      {task.minSteps !== undefined && (
        <Field
          label={"Or enter steps · Target " + task.minSteps}
          numeric
          value={steps}
          change={(v) => {
            setSteps(v);
            setSelection(undefined);
            setUploaded(undefined);
          }}
        />
      )}
      {feedback}
      <View style={ui.choices}>
        {(selection !== undefined || steps !== "") && (
          <Action
            label="Submit proof"
            onPress={() => void run(selection ? "Uploading and reviewing…" : "Checking steps…", send)}
          />
        )}
        <Action
          secondary
          label="Cancel"
          onPress={() => {
            setOpen(false);
            setSelection(undefined);
            setSteps("");
            setUploaded(undefined);
            setPickError("");
          }}
        />
      </View>
    </>
  );
}
