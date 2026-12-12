import type { Request, Response } from "express";
import { parseAvatar } from "../services/avatar.service.js";
import type { Avatar } from "../types/social.js";
import type { AuthContext } from "../types/auth.js";

export function actorId(req: Request) {
  return (req.res!.locals.auth as AuthContext).identity.userId;
}

export function requestOrigin(req: Request) {
  return `${req.protocol}://${req.get("host")}`;
}

export function readAvatar(req: Request) {
  const mimeType = req.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  return parseAvatar(req.body, mimeType);
}

export function sendAvatar(res: Response, avatar: Avatar) {
  res.set("X-Content-Type-Options", "nosniff").type(avatar.mimeType).send(avatar.data);
}
