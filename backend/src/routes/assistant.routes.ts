import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { ASSISTANT_REQUESTS_PER_MINUTE } from "../config/assistant.config.js";
import { createAssistantController } from "../controllers/assistant.controller.js";
import { actorId } from "../http/social.http.js";
import type { Assistant } from "../types/assistant.js";

export function createAssistantRouter(assistant?: Assistant) {
  const router = Router();
  const controller = createAssistantController(assistant);
  const limiter = rateLimit({
    windowMs: 60_000,
    limit: ASSISTANT_REQUESTS_PER_MINUTE,
    keyGenerator: (req) => actorId(req).toString(),
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many assistant requests", code: "RATE_LIMITED" },
  });

  router.post("/messages", limiter, controller.sendMessage);
  router.post("/actions/:actionId/confirm", controller.confirm);
  return router;
}
