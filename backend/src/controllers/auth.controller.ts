import type { Request, Response } from "express";
import { SessionModel } from "../models/session.model.js";
import { PushTokenModel } from "../models/push.model.js";
import { createNonce, login } from "../services/auth.service.js";
import { savePushToken } from "../services/push.service.js";
import type { AuthContext, GoogleVerifier } from "../types/auth.js";
import { googleLoginSchema, pushTokenSchema } from "../validators/auth.validators.js";

export async function registerPushToken(req: Request, res: Response) {
  const { token } = pushTokenSchema.parse(req.body);
  await savePushToken(token, (res.locals.auth as AuthContext).identity);
  res.sendStatus(204);
}

export async function nonce(_req: Request, res: Response) {
  res.json(await createNonce());
}
export function googleLogin(verify: GoogleVerifier) {
  return async (req: Request, res: Response) => {
    res.json(await login(googleLoginSchema.parse(req.body).idToken, verify));
  };
}
export function me(_req: Request, res: Response) {
  res.json({ user: (res.locals.auth as AuthContext).user });
}
export async function logout(_req: Request, res: Response) {
  const { sessionId } = (res.locals.auth as AuthContext).identity;
  await SessionModel.deleteOne({ _id: sessionId });
  await PushTokenModel.deleteMany({ sessionId });
  res.sendStatus(204);
}
export async function logoutAll(_req: Request, res: Response) {
  const { userId } = (res.locals.auth as AuthContext).identity;
  await SessionModel.deleteMany({ userId });
  await PushTokenModel.deleteMany({ userId });
  res.sendStatus(204);
}
