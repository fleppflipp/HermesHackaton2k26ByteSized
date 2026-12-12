import { CameraView, type CameraType } from "expo-camera";
import { useEffect, useRef, useState } from "react";
import { AppState, Text, View } from "react-native";

import { Action, Loading, useUiStyles } from "@/components/ui";
import { useTheme } from "@/theme/useTheme";

import { RecordButton, RecorderFrame, type RecorderProps } from "./RecorderFrame";
import modules from "./recorder.module.css";
import { deleteDraft } from "./tasksApi";

export function CameraRecorder({ onCancel, onRecorded }: RecorderProps) {
  return (
    <RecorderFrame onCancel={onCancel}>
      <VideoCapture onRecorded={onRecorded} />
    </RecorderFrame>
  );
}

function VideoCapture({ onRecorded }: Pick<RecorderProps, "onRecorded">) {
  const ui = useUiStyles();
  const styles = modules[useTheme()];
  const camera = useRef<CameraView>(null);
  const [facing, setFacing] = useState<CameraType>("back");
  const [ready, setReady] = useState(false);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const started = useRef(0);

  useEffect(() => {
    const listener = AppState.addEventListener("change", (status) => {
      if (status === "background" && started.current) camera.current?.stopRecording();
    });
    return () => {
      listener.remove();
      started.current = 0;
    };
  }, []);

  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => {
      if (started.current) setSeconds(Math.min(600, Math.floor((Date.now() - started.current) / 1000)));
    }, 250);
    return () => clearInterval(timer);
  }, [recording]);

  async function record() {
    if (!camera.current || started.current) return;
    setError("");
    started.current = Date.now();
    setRecording(true);
    try {
      const result = await camera.current.recordAsync({ maxDuration: 600 });
      if (!result?.uri) throw new Error();
      if (!started.current || Date.now() - started.current < 1000) {
        deleteDraft(result.uri);
        if (started.current) setError("Record at least one second of video.");
      } else {
        onRecorded(result.uri);
      }
    } catch {
      setError("Could not save your video. Check your storage and try again.");
    } finally {
      started.current = 0;
      setRecording(false);
      setSeconds(0);
    }
  }

  function flip() {
    if (started.current) return;
    setError("");
    setReady(false);
    setFacing(facing === "back" ? "front" : "back");
  }

  return (
    <>
      <View style={styles.preview}>
        <CameraView
          ref={camera}
          style={ui.scroll}
          mode="video"
          facing={facing}
          mute
          videoQuality="720p"
          videoBitrate={2_000_000}
          onCameraReady={() => setReady(true)}
          onMountError={() => {
            setReady(false);
            setError("Camera unavailable. Try switching cameras or close other camera apps.");
          }}
        />
      </View>
      <View style={ui.inlineSummary}>
        <Text style={[ui.meta, ui.rowCopy]}>
          Record up to 10 minutes without sound. Videos over 30 seconds become timelapses.
        </Text>
        {!recording && <Action label="Flip camera" secondary onPress={flip} />}
      </View>
      {error && (
        <Text accessibilityRole="alert" style={ui.error}>
          {error}
        </Text>
      )}
      {ready ? (
        <RecordButton
          recording={recording}
          seconds={seconds}
          onPress={() => (recording ? camera.current?.stopRecording() : void record())}
        />
      ) : (
        !error && <Loading label="Starting camera…" />
      )}
    </>
  );
}
