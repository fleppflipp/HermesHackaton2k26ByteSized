import type { Request, Response } from "express";
import { SessionModel } from "../models/session.model.js";
import { createNonce, login } from "../services/auth.service.js";
import type { AuthContext, GoogleVerifier } from "../types/auth.js";
import { googleLoginSchema } from "../validators/auth.validators.js";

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
  await SessionModel.deleteOne({ _id: (res.locals.auth as AuthContext).identity.sessionId });
  res.sendStatus(204);
}
export async function logoutAll(_req: Request, res: Response) {
  await SessionModel.deleteMany({ userId: (res.locals.auth as AuthContext).identity.userId });
  res.sendStatus(204);
}
