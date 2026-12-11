import express from "express";
import type { Logger } from "pino";
import { createHttpLogger } from "./config/httpLogger.config.js";
import { AppError } from "./errors/AppError.js";
import { errorMiddleware } from "./middlewares/error.middleware.js";
import { createGroupsRouter } from "./routes/groups.routes.js";
import { healthRouter } from "./routes/health.routes.js";
import { usersRouter } from "./routes/users.routes.js";
import type { ProofReviewer } from "./types/social.js";

export function createApp(
  logger: Logger,
  { enableSocial = true, reviewer }: { enableSocial?: boolean; reviewer?: ProofReviewer } = {},
) {
  const app = express();

  app.disable("x-powered-by");
  app.use(createHttpLogger(logger));
  app.use(express.json());
  app.use("/api/health", healthRouter);
  if (enableSocial) {
    app.use("/api/users", usersRouter);
    app.use("/api/groups", createGroupsRouter(reviewer));
  }
  app.use((_req, _res, next) => {
    next(new AppError(404, "Route not found", "NOT_FOUND"));
  });
  app.use(errorMiddleware);

  return app;
}
