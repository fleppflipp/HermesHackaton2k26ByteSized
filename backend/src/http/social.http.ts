import type { Request, Response } from "express";
import { parseAvatar } from "../services/avatar.service.js";
import type { Avatar } from "../types/social.js";
import { parseActorId } from "../validators/social.validators.js";

export function actorId(req: Request) {
  return parseActorId(req.get("x-user-id"));
}

export function readAvatar(req: Request) {
  const mimeType = req.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  return parseAvatar(req.body, mimeType);
}

export function sendAvatar(res: Response, avatar: Avatar) {
  res.set("X-Content-Type-Options", "nosniff").type(avatar.mimeType).send(avatar.data);
}
