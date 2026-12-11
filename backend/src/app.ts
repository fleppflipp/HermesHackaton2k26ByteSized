import express from "express";
import type { Logger } from "pino";
import { createHttpLogger } from "./config/httpLogger.config.js";
import { AppError } from "./errors/AppError.js";
import { errorMiddleware } from "./middlewares/error.middleware.js";
import { healthRouter } from "./routes/health.routes.js";

export function createApp(logger: Logger) {
  const app = express();

  app.disable("x-powered-by");
  app.use(createHttpLogger(logger));
  app.use(express.json());
  app.use("/api/health", healthRouter);
  app.use((_req, _res, next) => {
    next(new AppError(404, "Route not found", "NOT_FOUND"));
  });
  app.use(errorMiddleware);

  return app;
}
