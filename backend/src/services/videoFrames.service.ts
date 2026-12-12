import { execFile } from "node:child_process";
import { promisify } from "node:util";
import ffmpegModule from "ffmpeg-static";
import { AppError } from "../errors/AppError.js";
import {
  FFMPEG_TIMEOUT_MS,
  FRAME_JPEG_QSCALE,
  FRAME_LONG_SIDE_PX,
  FRAME_SECONDS_STEP,
  MAX_FRAMES,
  MIN_FRAMES,
} from "../config/proof.config.js";
import type { VideoFrame } from "../types/social.js";

// ffmpeg-static is CommonJS: NodeNext types its default import as the module namespace, but at runtime it is the path.
const ffmpegPath = ffmpegModule as unknown as string | null;
const execFileAsync = promisify(execFile);
const DURATION_PATTERN = /Duration: (\d+):(\d{2}):(\d{2}(?:\.\d+)?)/;
const VIDEO_STREAM_PATTERN = /Stream #\S+.*Video:/;
const MAX_FRAME_BUFFER_BYTES = 10 * 1024 * 1024;
const MIN_USABLE_FRAMES = 2;
const END_MARGIN_SECONDS = 0.25;

function requireFfmpeg(): string {
  if (!ffmpegPath) {
    throw new Error("ffmpeg binary is not available on this platform");
  }
  return ffmpegPath;
}

export async function probeVideo(path: string): Promise<{ durationSeconds: number }> {
  let stderr: string;
  try {
    await execFileAsync(requireFfmpeg(), ["-hide_banner", "-i", path], {
      encoding: "utf8",
      timeout: FFMPEG_TIMEOUT_MS,
    });
    stderr = "";
  } catch (error) {
    stderr = (error as { stderr?: unknown }).stderr?.toString() ?? "";
  }

  const duration = DURATION_PATTERN.exec(stderr);
  if (!duration || !VIDEO_STREAM_PATTERN.test(stderr)) {
    throw new AppError(422, "The video could not be read.", "UNREADABLE_VIDEO");
  }
  const [, hours, minutes, seconds] = duration;
  return { durationSeconds: Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds) };
}

async function extractFrame(binary: string, path: string, timestampSeconds: number): Promise<VideoFrame> {
  const side = FRAME_LONG_SIDE_PX;
  const { stdout } = await execFileAsync(
    binary,
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-ss",
      timestampSeconds.toFixed(3),
      "-i",
      path,
      "-frames:v",
      "1",
      "-an",
      "-vf",
      `scale=w='min(${side},iw)':h='min(${side},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`,
      "-q:v",
      String(FRAME_JPEG_QSCALE),
      "-f",
      "image2pipe",
      "-c:v",
      "mjpeg",
      "pipe:1",
    ],
    { encoding: "buffer", maxBuffer: MAX_FRAME_BUFFER_BYTES, timeout: FFMPEG_TIMEOUT_MS },
  );
  return { timestampSeconds, jpeg: stdout };
}

export async function extractFrames(path: string, durationSeconds: number): Promise<VideoFrame[]> {
  const binary = requireFfmpeg();
  const count = Math.min(MAX_FRAMES, Math.max(MIN_FRAMES, Math.round(durationSeconds / FRAME_SECONDS_STEP) + 1));
  const lastTimestamp = Math.max(0, durationSeconds - END_MARGIN_SECONDS);
  const frames = await Promise.all(
    Array.from({ length: count }, (_, index) => extractFrame(binary, path, (index * lastTimestamp) / (count - 1))),
  );
  const usable = frames.filter((frame) => frame.jpeg.length > 0);
  if (usable.length < MIN_USABLE_FRAMES) {
    throw new Error("Could not extract enough frames from the video");
  }
  return usable;
}
