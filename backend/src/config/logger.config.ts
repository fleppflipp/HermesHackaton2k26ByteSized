import { pino, type Logger } from "pino";
import type { Environment } from "./environment.config.js";

export function createLogger({ LOG_LEVEL, NODE_ENV }: Environment): Logger {
  return pino({
    level: LOG_LEVEL,
    redact: {
      paths: ["req.headers.authorization", "req.headers.cookie", 'res.headers["set-cookie"]'],
      remove: true,
    },
    transport: NODE_ENV === "development" ? { target: "pino-pretty" } : undefined,
  });
}
