import express from "express";
import type { Logger } from "pino";
import { createHttpLogger } from "./config/httpLogger.config.js";
import { AppError } from "./errors/AppError.js";
import { errorMiddleware } from "./middlewares/error.middleware.js";
import { requireAuth } from "./middlewares/auth.middleware.js";
import { createAssistantRouter } from "./routes/assistant.routes.js";
import { createAuthRouter } from "./routes/auth.routes.js";
import { createGroupsRouter } from "./routes/groups.routes.js";
import { healthRouter } from "./routes/health.routes.js";
import { inviteRouter } from "./routes/invite.routes.js";
import { usersRouter } from "./routes/users.routes.js";
import { pushRouter } from "./routes/push.routes.js";
import type { Assistant } from "./types/assistant.js";
import type { ProofReviewer } from "./types/social.js";
import type { GoogleVerifier } from "./types/auth.js";

export function createApp(
  logger: Logger,
  {
    reviewer,
    assistant,
    verifyGoogle,
    trustProxyIp,
  }: { reviewer?: ProofReviewer; assistant?: Assistant; verifyGoogle: GoogleVerifier; trustProxyIp?: string },
) {
  const app = express();

  app.disable("x-powered-by");
  app.use(createHttpLogger(logger));
  if (trustProxyIp) {
    app.set("trust proxy", trustProxyIp);
    app.use((req, _res, next) => {
      if (!req.secure) return next(new AppError(403, "HTTPS required", "HTTPS_REQUIRED"));
      next();
    });
  }
  app.use(express.json());
  app.use("/api/health", healthRouter);
  app.use("/invite", inviteRouter);
  app.use("/api/auth", createAuthRouter(verifyGoogle));
  app.use("/api/users", requireAuth, usersRouter);
  app.use("/api/push", requireAuth, pushRouter);
  app.use("/api/groups", requireAuth, createGroupsRouter(reviewer));
  app.use("/api/assistant", requireAuth, createAssistantRouter(assistant));
  app.use((_req, _res, next) => {
    next(new AppError(404, "Route not found", "NOT_FOUND"));
  });
  app.use(errorMiddleware);

  return app;
}
