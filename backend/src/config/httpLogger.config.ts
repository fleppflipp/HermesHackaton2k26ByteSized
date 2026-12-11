import type { Logger } from "pino";
import { pinoHttp } from "pino-http";

export function createHttpLogger(logger: Logger) {
  return pinoHttp({ logger });
}
