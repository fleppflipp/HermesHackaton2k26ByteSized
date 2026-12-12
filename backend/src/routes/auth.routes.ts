import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { googleLogin, logout, logoutAll, me, nonce } from "../controllers/auth.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import type { GoogleVerifier } from "../types/auth.js";

export function createAuthRouter(verify: GoogleVerifier) {
  const router = Router();
  const limiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: 100,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many authentication attempts", code: "RATE_LIMITED" },
  });
  router.post("/nonce", limiter, nonce);
  router.post("/google", limiter, googleLogin(verify));
  router.use(requireAuth);
  router.get("/me", me);
  router.post("/logout", logout);
  router.post("/logout-all", logoutAll);
  return router;
}
