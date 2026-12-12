import { AppError } from "../errors/AppError.js";
import { MAX_AVATAR_BYTES } from "../config/social.config.js";
import type { Avatar } from "../types/social.js";

const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const jpegSignature = Buffer.from([0xff, 0xd8, 0xff]);

export function detectImageType(data: Buffer) {
  if (data.subarray(0, 8).equals(pngSignature)) return "image/png";
  if (data.subarray(0, 3).equals(jpegSignature)) return "image/jpeg";
  if (data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP") {
    return "image/webp";
  }
}

export function parseAvatar(data: unknown, contentType: string | undefined): Avatar {
  if (!Buffer.isBuffer(data) || data.length === 0) {
    throw new AppError(415, "Send a PNG, JPEG or WebP image as the request body", "INVALID_AVATAR");
  }
  if (data.length > MAX_AVATAR_BYTES) {
    throw new AppError(413, "Avatar is too large", "PAYLOAD_TOO_LARGE");
  }
  const mimeType = detectImageType(data);
  if (!mimeType || mimeType !== contentType) {
    throw new AppError(415, "The image format must match Content-Type", "INVALID_AVATAR");
  }
  return { data, mimeType };
}
