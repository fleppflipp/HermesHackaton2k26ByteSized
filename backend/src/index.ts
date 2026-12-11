import "dotenv/config";
import { pino } from "pino";
import { createApp } from "./app.js";
import { connectDatabase, disconnectDatabase } from "./config/database.config.js";
import { readEnvironment } from "./config/environment.config.js";
import { createLogger } from "./config/logger.config.js";

let logger = pino();

try {
  const environment = readEnvironment();
  logger = createLogger(environment);
  const app = createApp(logger);
  const { HOST: host, PORT: port, MONGO_URI: mongoUri } = environment;

  await connectDatabase(mongoUri);
  await new Promise<void>((resolve, reject) => {
    app.listen(port, host, (error?: Error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });

  logger.info({ host, port }, "Backend listening");
} catch (error) {
  process.exitCode = 1;
  const reason = error instanceof Error ? error.message : "Unknown startup error";
  logger.error({ reason }, "Backend startup failed");
  try {
    await disconnectDatabase();
  } catch {
    logger.error("Could not close the MongoDB connection");
  }
}
