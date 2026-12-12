import { resolve } from "node:path";

export const PROOF_STORAGE_DIR = resolve("uploads", "proofs");
export const MAX_PROOF_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_PROOF_VIDEO_BYTES = 100 * 1024 * 1024;
export const MIN_VIDEO_SECONDS = 1;
export const MAX_VIDEO_SECONDS = 61;
export const FRAME_SECONDS_STEP = 5;
export const MIN_FRAMES = 3;
export const MAX_FRAMES = 8;
export const FRAME_LONG_SIDE_PX = 1280;
export const FRAME_JPEG_QSCALE = 4;
export const FFMPEG_TIMEOUT_MS = 15_000;
export const AI_REVIEW_TIMEOUT_MS = 25_000;
export const AI_REVIEW_MAX_RETRIES = 1;
export const AI_MAX_COMPLETION_TOKENS = 1000;
export const AI_REASON_MAX_CHARS = 500;
