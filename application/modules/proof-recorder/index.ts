import { requireOptionalNativeModule } from "expo";

type ScreenRecording = {
  sessionId: string;
  status: "recording" | "ready" | "error";
  uri?: string;
  error?: string;
};

type ProofRecorder = {
  startScreenRecording(sessionId: string): Promise<boolean>;
  stopScreenRecording(): Promise<void>;
  getScreenRecording(): Promise<ScreenRecording | null>;
  clearScreenRecording(): Promise<void>;
  getExportProgress(): Promise<number | null>;
  createTimelapse(
    uri: string,
    type: "video" | "screen_recording",
  ): Promise<{ uri: string; originalDurationSeconds: number; durationSeconds: number; speedMultiplier: number }>;
};

const recorder = requireOptionalNativeModule<ProofRecorder>("ProofRecorder");

function requireRecorder() {
  if (!recorder) {
    throw new Error("Recording requires the latest Prezent Android build.");
  }
  return recorder;
}

export async function startScreenRecording(sessionId: string) {
  return requireRecorder().startScreenRecording(sessionId);
}

export async function stopScreenRecording() {
  return requireRecorder().stopScreenRecording();
}

export async function getScreenRecording() {
  return recorder?.getScreenRecording() ?? null;
}

export async function clearScreenRecording() {
  return recorder?.clearScreenRecording();
}

export async function createTimelapse(uri: string, type: "video" | "screen_recording") {
  return requireRecorder().createTimelapse(uri, type);
}

export async function getExportProgress() {
  return recorder?.getExportProgress() ?? null;
}
