import type { Request, Response } from "express";
import { actorId, readAvatar, sendAvatar } from "../http/social.http.js";
import {
  requireVisibleUser,
  getUserAvatar,
  requireUser,
  setUserAvatar,
  updateUser,
  userProfile,
} from "../services/user.service.js";
import { getUserStreak } from "../services/submission.service.js";
import { objectId } from "../validators/social.validators.js";
import { userProfileSchema } from "../validators/user.validators.js";

export async function viewUser(req: Request, res: Response) {
  const userId = objectId.parse(req.params.userId);
  await requireVisibleUser(actorId(req), userId);
  const user = await requireUser(userId);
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
  const userId = objectId.parse(req.params.userId);
  await requireVisibleUser(actorId(req), userId);
  sendAvatar(res, await getUserAvatar(userId));
}

export async function viewStreak(req: Request, res: Response) {
  res.json(await getUserStreak(actorId(req)));
}
