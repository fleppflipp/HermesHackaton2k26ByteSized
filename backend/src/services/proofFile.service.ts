import { createHash } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Types } from "mongoose";
import {
  MAX_PROOF_IMAGE_BYTES,
  MAX_PROOF_VIDEO_BYTES,
  MAX_VIDEO_SECONDS,
  MIN_VIDEO_SECONDS,
  PROOF_STORAGE_DIR,
} from "../config/proof.config.js";
import { AppError } from "../errors/AppError.js";
import { ProofFileModel } from "../models/proofFile.model.js";
import type { MediaProof, MediaProofType, ReviewMedia, Timelapse } from "../types/social.js";
import { detectImageType } from "./avatar.service.js";
import { requireMembership } from "./group.service.js";
import { extractFrames, probeVideo } from "./videoFrames.service.js";

const extensions: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
};

function storagePath(fileId: Types.ObjectId | string, mimeType: string) {
  return join(PROOF_STORAGE_DIR, `${fileId.toString()}.${extensions[mimeType]}`);
}

function invalidProof() {
  return new AppError(415, "The file must be an allowed proof format matching its Content-Type", "INVALID_PROOF_FILE");
}

function checkProofData(type: MediaProofType, data: unknown, contentType: string | undefined): Buffer {
  if (!Buffer.isBuffer(data) || data.length === 0 || !contentType) throw invalidProof();
  const isImage = type === "screenshot";
  const maxBytes = isImage ? MAX_PROOF_IMAGE_BYTES : MAX_PROOF_VIDEO_BYTES;
  if (data.length > maxBytes) throw new AppError(413, "Proof file is too large", "PAYLOAD_TOO_LARGE");
  if (isImage) {
    if (detectImageType(data) !== contentType) throw invalidProof();
  } else {
    const matches = contentType === "video/mp4" || contentType === "video/quicktime";
    if (!matches || data.toString("ascii", 4, 8) !== "ftyp") throw invalidProof();
  }
  return data;
}

function reused() {
  return new AppError(409, "This file was already uploaded as proof", "PROOF_REUSED");
}

export async function saveProofFile(
  groupId: Types.ObjectId,
  userId: Types.ObjectId,
  type: MediaProofType,
  data: unknown,
  contentType?: string,
  timelapse?: Timelapse,
) {
  await requireMembership(groupId, userId);
  const body = checkProofData(type, data, contentType);
  const mimeType = contentType as string;
  const sha256 = createHash("sha256").update(body).digest("hex");
  if (await ProofFileModel.exists({ groupId, userId, sha256 })) throw reused();

  const fileId = new Types.ObjectId();
  const path = storagePath(fileId, mimeType);
  await mkdir(PROOF_STORAGE_DIR, { recursive: true });
  await writeFile(path, body);
  try {
    let durationSeconds: number | undefined;
    if (type !== "screenshot") {
      durationSeconds = (await probeVideo(path)).durationSeconds;
      if (durationSeconds < MIN_VIDEO_SECONDS) {
        throw new AppError(422, "Video must be at least 1 second long", "VIDEO_TOO_SHORT");
      }
      if (durationSeconds > MAX_VIDEO_SECONDS) {
        throw new AppError(422, "Video must be at most 60 seconds long", "VIDEO_TOO_LONG");
      }
      if (timelapse && Math.abs(timelapse.originalDurationSeconds / timelapse.speedMultiplier - durationSeconds) > 1) {
        throw new AppError(422, "Timelapse metadata does not match the video length", "INVALID_TIMELAPSE");
      }
    }
    await ProofFileModel.create({
      _id: fileId,
      groupId,
      userId,
      type,
      mimeType,
      sizeBytes: body.length,
      sha256,
      durationSeconds,
      timelapse,
    });
    return {
      fileId: fileId.toString(),
      type,
      mimeType,
      sizeBytes: body.length,
      ...(durationSeconds === undefined ? {} : { durationSeconds }),
      timelapse,
      url: `/api/groups/${groupId.toString()}/proofs/${fileId.toString()}`,
    };
  } catch (error) {
    await unlink(path).catch(() => undefined);
    if ((error as { code?: number }).code === 11000) throw reused();
    throw error;
  }
}

export async function getProofFile(groupId: Types.ObjectId, userId: Types.ObjectId, fileId: Types.ObjectId) {
  await requireMembership(groupId, userId);
  const file = await ProofFileModel.findOne({ _id: fileId, groupId }).lean();
  if (!file) throw new AppError(404, "Proof file not found", "PROOF_FILE_NOT_FOUND");
  return { path: storagePath(fileId, file.mimeType), mimeType: file.mimeType };
}

export async function claimProofFile(groupId: Types.ObjectId, userId: Types.ObjectId, proof: MediaProof) {
  const _id = new Types.ObjectId(proof.fileId);
  const claimed = await ProofFileModel.findOneAndUpdate(
    { _id, groupId, userId, type: proof.type, claimedAt: { $exists: false } },
    { $set: { claimedAt: new Date() } },
  );
  if (claimed) return;
  const file = await ProofFileModel.findOne({ _id, groupId, userId }).lean();
  if (!file) throw new AppError(404, "Proof file not found", "PROOF_FILE_NOT_FOUND");
  if (file.type !== proof.type) {
    throw new AppError(409, "Proof type does not match the uploaded file", "PROOF_TYPE_MISMATCH");
  }
  throw new AppError(409, "This proof file was already used for a submission", "PROOF_FILE_USED");
}

export async function loadReviewMedia(proof: MediaProof): Promise<ReviewMedia> {
  const file = await ProofFileModel.findById(proof.fileId).lean();
  if (!file) throw new AppError(404, "Proof file not found", "PROOF_FILE_NOT_FOUND");
  const path = storagePath(proof.fileId, file.mimeType);
  if (file.type === "screenshot") {
    return { type: "screenshot", mimeType: file.mimeType, data: await readFile(path) };
  }
  const durationSeconds = file.durationSeconds as number;
  return {
    type: file.type,
    durationSeconds,
    timelapse: file.timelapse,
    frames: await extractFrames(path, durationSeconds),
  };
}
