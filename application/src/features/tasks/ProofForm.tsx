import { useState } from "react";
import { Image, Modal, Platform, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Action, ActionFeedback, Loading, Panel, ScreenScroll, TextField, useUiStyles } from "@/components/ui";
import { userId } from "@/features/api";
import { useTheme } from "@/theme/useTheme";

import { CameraRecorder } from "./CameraRecorder";
import { duration, Movie } from "./ProofPlayer";
import { useAsyncAction } from "@/hooks/useAsyncAction";
import modules from "./recorder.module.css";
import { pickMedia, submit, uploadMedia, type Media, type Proof, type Selection, type Task } from "./tasksApi";
import { useProofCapture } from "./useProofCapture";

const media: Record<Media, string> = {
  screenshot: "Screenshot",
  video: "Video",
  screen_recording: "Screen recording",
};

function Preview({ selection }: { selection: Selection }) {
  const ui = useUiStyles();
  const [failed, fail] = useState(false);
  const { asset, type, video } = selection;
  const props = { media: { uri: asset.uri }, ready: () => undefined, fail };
  return (
    <Panel>
      <Text style={ui.title}>{asset.name}</Text>
      {failed ? (
        <Text style={[ui.body, ui.error]}>
          Could not preview this file. Check the recording or choose another file.
        </Text>
      ) : type === "screenshot" ? (
        <Image
          source={{ uri: asset.uri }}
          resizeMode="contain"
          style={{ width: ui.proof.width, height: ui.proof.height }}
          accessibilityLabel="Selected screenshot"
          onError={() => fail(true)}
        />
      ) : (
        <Movie {...props} />
      )}
      {video && video.speedMultiplier > 1 && (
        <Text style={[ui.label, ui.accent]}>
          Timelapse · {duration(video.originalDurationSeconds)} → {duration(video.durationSeconds)} ·{" "}
          {Number(video.speedMultiplier.toFixed(2))}×
        </Text>
      )}
      {asset.size !== undefined && <Text style={ui.meta}>{(asset.size / 1048576).toFixed(2)} MB</Text>}
    </Panel>
  );
}

type Props = { path: string; task: Task; refresh: () => void; solo: boolean; rejected: boolean };

export function ProofForm({ path, task, refresh, solo, rejected }: Props) {
  const ui = useUiStyles();
  const styles = modules[useTheme()];
  const capture = useProofCapture(JSON.stringify([userId, path, task._id]));
  const { selection, mode, processing, retry } = capture;
  const [files, showFiles] = useState(false);
  const [steps, setSteps] = useState("");
  const [uploaded, setUploaded] = useState<Proof>();
  const { busy, error, run, clearError } = useAsyncAction(refresh);
  const feedback = <ActionFeedback busy={busy} error={error} />;

  if (!capture.open)
    return <Action label={rejected ? "Try again" : "Add proof"} onPress={() => capture.setOpen(true)} />;
  if (mode === "video")
    return (
      <CameraRecorder
        onCancel={() => capture.setMode(undefined)}
        onRecorded={(uri) => void capture.prepare({ type: "video", uri })}
      />
    );

  async function choose(type: Media) {
    capture.setError("");
    try {
      const file = await pickMedia(type);
      if (file) {
        capture.setSelection(file);
        setSteps("");
      }
    } catch (e) {
      capture.setError(e instanceof Error ? e.message : "Could not open this file.");
    }
  }

  function reset() {
    capture.discard();
    setUploaded(undefined);
    setSteps("");
    clearError();
  }

  function close() {
    if (busy || processing || mode) return;
    reset();
    showFiles(false);
    capture.setOpen(false);
  }

  async function send() {
    if (selection) {
      const proof = uploaded ?? (await uploadMedia(path, selection));
      setUploaded(proof);
      await submit(path, task._id, proof);
    } else {
      await submit(path, task._id, { type: "step_count", stepCount: Number(steps) });
    }
    close();
  }

  const recording = mode === "screen_recording";
  return (
    <Modal onRequestClose={close} presentationStyle="fullScreen">
      <SafeAreaView style={styles.screen}>
        <ScreenScroll>
          <View style={ui.row}>
            <Text accessibilityRole="header" style={[ui.title, ui.rowCopy]}>
              {selection ? "Review proof" : recording ? "Screen recording" : "Add proof"}
            </Text>
            {!busy && !processing && !recording && <Action label="Cancel" secondary onPress={close} />}
          </View>
          <View style={ui.section}>
            <Text style={ui.title}>{task.title}</Text>
            <Text style={ui.body}>{task.description}</Text>
          </View>
          {busy ? (
            feedback
          ) : processing ? (
            <Loading label={"Preparing video…" + (capture.progress === null ? "" : " " + capture.progress + "%")} />
          ) : recording ? (
            <Panel>
              <Text style={ui.label}>Recording starts 3 seconds after permission.</Text>
              <Text style={ui.body}>
                Switch to the app you want to show. Stop here or from the notification, then return to preview your
                proof.
              </Text>
              <Action label="Stop recording" onPress={capture.stop} />
            </Panel>
          ) : retry ? (
            <View style={ui.choices}>
              <Action label="Retry processing" onPress={() => void capture.prepare(retry)} />
              <Action secondary label="Discard" onPress={reset} />
            </View>
          ) : (
            <>
              <Text style={ui.meta}>
                AI reviews images and video frames.{" "}
                {solo ? "Your proof is private." : "Group members can view your proof."}
              </Text>
              {selection ? (
                <Preview selection={selection} />
              ) : (
                <>
                  {Platform.OS === "android" && (
                    <Panel>
                      <Action label="Record video" onPress={() => void capture.record("video")} />
                      <Text style={ui.meta}>
                        Silent video up to 10 minutes. Longer clips speed up to fit 30 seconds.
                      </Text>
                      <Action label="Record screen" onPress={() => void capture.record("screen_recording")} />
                      <Text style={ui.meta}>
                        Up to 10 minutes without sound, shortened to 30 seconds. Share a single app when available to
                        keep notifications private.
                      </Text>
                    </Panel>
                  )}
                  <Action label="Choose existing file" secondary expanded={files} onPress={() => showFiles(!files)} />
                  {files && (
                    <Panel>
                      <View style={ui.choices}>
                        {(Object.keys(media) as Media[]).map((type) => (
                          <Action key={type} secondary label={media[type]} onPress={() => void choose(type)} />
                        ))}
                      </View>
                      <Text style={ui.meta}>
                        PNG, JPEG or WebP up to 10 MB · MP4 or MOV up to 100 MB, 1–60 seconds ·
                      </Text>
                    </Panel>
                  )}
                  {task.minSteps !== undefined && (
                    <TextField
                      label={"Or enter steps · Target " + task.minSteps}
                      numeric
                      value={steps}
                      onChangeText={setSteps}
                    />
                  )}
                </>
              )}
              {feedback}
              <View style={ui.choices}>
                {(selection !== undefined || steps !== "") && (
                  <Action
                    label="Submit proof"
                    onPress={() => void run(selection ? "Uploading and reviewing…" : "Checking steps…", send)}
                  />
                )}
                {selection?.captured && selection.type !== "screenshot" && (
                  <Action
                    label="Retake"
                    secondary
                    onPress={() => {
                      reset();
                      if (selection.type !== "screenshot") void capture.record(selection.type);
                    }}
                  />
                )}
                {selection && <Action secondary label="Discard" onPress={reset} />}
              </View>
            </>
          )}
          {capture.error && (
            <Text accessibilityRole="alert" style={[ui.body, ui.error]}>
              {capture.error}
            </Text>
          )}
        </ScreenScroll>
      </SafeAreaView>
    </Modal>
  );
}
