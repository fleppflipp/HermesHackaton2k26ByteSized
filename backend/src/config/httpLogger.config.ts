import type { Logger } from "pino";
import { pinoHttp } from "pino-http";

export function createHttpLogger(logger: Logger) {
  return pinoHttp({
    logger,
    serializers: {
      req: (req: { id: string | number; method: string }) => ({ id: req.id, method: req.method }),
      res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      err: () => ({}),
    },
  });
}
