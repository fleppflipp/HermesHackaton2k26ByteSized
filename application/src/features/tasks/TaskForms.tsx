import { useState } from "react";
import { Text, View } from "react-native";

import { Action, ActionFeedback, Choice, Panel, TextField, useUiStyles } from "@/components/ui";
import { useAsyncAction } from "@/hooks/useAsyncAction";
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
  const { run, busy, error } = useAsyncAction(refresh);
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
      <TextField label="Task name" value={title} onChangeText={setTitle} maxLength={100} />
      <TextField
        label="What should the proof show?"
        value={description}
        onChangeText={setDescription}
        maxLength={500}
        multiline
      />
      <View style={ui.choices}>
        <Choice label="Once" selected={cadence === "once"} onPress={() => setCadence("once")} />
        <Choice label="Daily (UTC)" selected={cadence === "daily"} onPress={() => setCadence("daily")} />
      </View>
      <TextField label="Screen time reward (minutes)" numeric value={reward} onChangeText={setReward} maxLength={6} />
      <TextField label="Step target (optional)" numeric value={steps} onChangeText={setSteps} maxLength={6} />
      {others > 0 && (
        <TextField
          label={"Member approvals after review (0–" + others + ")"}
          numeric
          value={votes}
          onChangeText={setVotes}
          maxLength={6}
        />
      )}
      <ActionFeedback busy={busy} error={error} />
      {!busy && (
        <View style={ui.choices}>
          <Action label="Create task" onPress={() => void run("Creating task…", save)} />
          <Action label="Cancel" variant="secondary" onPress={() => setOpen(false)} />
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
  const { busy, error, run } = useAsyncAction(refresh);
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
  if (busy) return <ActionFeedback busy={busy} error={error} />;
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
        <TextField
          label={"Or enter steps · Target " + task.minSteps}
          numeric
          value={steps}
          maxLength={6}
          onChangeText={(v) => {
            setSteps(v);
            setSelection(undefined);
            setUploaded(undefined);
          }}
        />
      )}
      <ActionFeedback busy={busy} error={error} />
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
          variant="secondary"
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
