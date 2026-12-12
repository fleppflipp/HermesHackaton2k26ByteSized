import { File } from "expo-file-system";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, AppState, PermissionsAndroid, Platform } from "react-native";

import {
  clearScreenRecording,
  createTimelapse,
  getExportProgress,
  getScreenRecording,
  startScreenRecording,
  stopScreenRecording,
} from "../../../modules/proof-recorder";
import { deleteDraft, type Recording, type Selection } from "./tasksApi";

type Video = { type: "video" | "screen_recording"; uri: string };

export function useProofCapture(sessionId: string) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Recording>();
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [retry, setRetry] = useState<Video>();
  const [error, setError] = useState("");
  const [selection, setSelection] = useState<Selection>();
  const mounted = useRef(true);

  const prepare = useCallback(async (input: Video) => {
    setMode(undefined);
    setProcessing(true);
    setProgress(null);
    setError("");
    setRetry(undefined);
    try {
      const video = await createTimelapse(input.uri, input.type);
      if (video.uri !== input.uri) deleteDraft(input.uri);
      if (!mounted.current) {
        deleteDraft(video.uri);
        return;
      }
      const file = new File(video.uri);
      setSelection({
        type: input.type,
        asset: { uri: video.uri, name: input.type === "video" ? "Video" : "Screen recording", size: file.size },
        captured: true,
        mime: "video/mp4",
        video,
      });
    } catch (e) {
      if (!mounted.current) deleteDraft(input.uri);
      else {
        setError(e instanceof Error ? e.message : "Could not process the recording.");
        setRetry(input);
      }
    } finally {
      setProcessing(false);
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!processing) return;
    const timer = setInterval(() => {
      void getExportProgress().then(setProgress, () => setProgress(null));
    }, 500);
    return () => clearInterval(timer);
  }, [processing]);

  // A notification can finish capture while React is suspended or after the activity was recreated.
  useEffect(() => {
    if (Platform.OS !== "android") return;
    let cancelled = false;
    let checking = false;
    async function check() {
      if (checking) return;
      checking = true;
      try {
        const result = await getScreenRecording();
        if (cancelled || result?.sessionId !== sessionId) return;
        setOpen(true);
        if (result.status === "recording") {
          setMode("screen_recording");
          return;
        }
        await clearScreenRecording();
        setMode(undefined);
        if (result.status === "ready" && result.uri) {
          void prepare({ uri: result.uri, type: "screen_recording" });
        } else {
          setError(result.error ?? "Could not save your screen recording.");
        }
      } catch {
        if (!cancelled && mode === "screen_recording") {
          setError("Could not check the recording. Try again.");
          setMode(undefined);
        }
      } finally {
        checking = false;
      }
    }
    void check();
    const timer =
      mode === "screen_recording"
        ? setInterval(() => {
            if (AppState.currentState === "active") void check();
          }, 750)
        : undefined;
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [sessionId, mode, prepare]);

  async function record(type: Recording) {
    setError("");
    if (type !== "screen_recording") {
      setMode(type);
      return;
    }
    try {
      const previous = await getScreenRecording();
      if (previous?.sessionId === sessionId) {
        setMode(type);
        return;
      }
      if (previous) {
        if (previous.status === "recording") setError("Stop the current recording from the notification first.");
        else
          Alert.alert(
            "Another screen recording is waiting",
            "Return to its task to review it, or discard it before starting a new one.",
            [
              { text: "Cancel", style: "cancel" },
              {
                text: "Discard",
                style: "destructive",
                onPress: () => {
                  if (previous.uri) deleteDraft(previous.uri);
                  void clearScreenRecording();
                },
              },
            ],
          );
        return;
      }
      if (Platform.OS === "android" && Platform.Version >= 33) {
        await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
      }
      if (await startScreenRecording(sessionId)) setMode(type);
    } catch {
      setError("Screen recording could not start. Check your permissions and try again.");
    }
  }

  function discard() {
    if (selection?.captured) deleteDraft(selection.asset.uri);
    if (retry) deleteDraft(retry.uri);
    setRetry(undefined);
    setSelection(undefined);
    setError("");
  }

  function stop() {
    void stopScreenRecording().catch(() => setError("Could not stop recording. Use the Android recording controls."));
  }

  return {
    open,
    setOpen,
    mode,
    setMode,
    processing,
    progress,
    retry,
    error,
    setError,
    selection,
    setSelection,
    prepare,
    record,
    stop,
    discard,
  };
}
