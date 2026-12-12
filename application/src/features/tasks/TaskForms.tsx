import { useState } from "react";
import { Text, View } from "react-native";

import { Action, ActionFeedback, Choice, Panel, TextField, useUiStyles } from "@/components/ui";
import { useAsyncAction } from "@/hooks/useAsyncAction";
import { createTask, type Task } from "./tasksApi";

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
