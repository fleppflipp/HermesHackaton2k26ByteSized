import type { RequestHandler } from "express";
import { AppError } from "../errors/AppError.js";
import { authenticate } from "../services/auth.service.js";

export const requireAuth: RequestHandler = async (req, res, next) => {
  const match = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(req.get("authorization") ?? "");
  if (!match) throw new AppError(401, "Invalid or expired authentication", "UNAUTHORIZED");
  res.locals.auth = await authenticate(match[1]);
  next();
};
