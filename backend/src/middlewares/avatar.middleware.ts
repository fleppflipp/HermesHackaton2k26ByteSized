import { raw } from "express";
import { MAX_AVATAR_BYTES } from "../config/social.config.js";

export const avatarBody = raw({ type: ["image/png", "image/jpeg", "image/webp"], limit: MAX_AVATAR_BYTES });
