import type { Request, Response } from "express";
import { actorId, readAvatar, sendAvatar } from "../http/social.http.js";
import {
  createUser,
  getUserAvatar,
  requireUser,
  setUserAvatar,
  updateUser,
  userProfile,
} from "../services/user.service.js";
import { objectId } from "../validators/social.validators.js";
import { userProfileSchema } from "../validators/user.validators.js";

export async function registerUser(req: Request, res: Response) {
  const profile = userProfileSchema.parse(req.body);
  res.status(201).json(await createUser(profile));
}

export async function viewUser(req: Request, res: Response) {
  const user = await requireUser(objectId.parse(req.params.userId));
  res.json(userProfile(user));
}

export async function editUser(req: Request, res: Response) {
  const profile = userProfileSchema.parse(req.body);
  res.json(await updateUser(actorId(req), profile));
}

export async function uploadUserAvatar(req: Request, res: Response) {
  await setUserAvatar(actorId(req), readAvatar(req));
  res.sendStatus(204);
}

export async function viewUserAvatar(req: Request, res: Response) {
  sendAvatar(res, await getUserAvatar(objectId.parse(req.params.userId)));
}
