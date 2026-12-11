import "dotenv/config";
import { pino } from "pino";
import { createApp } from "./app.js";
import { connectDatabase, disconnectDatabase } from "./config/database.config.js";
import { readEnvironment } from "./config/environment.config.js";
import { createLogger } from "./config/logger.config.js";
import { AppUsageEventModel } from "./models/appUsageEvent.model.js";
import { GroupModel } from "./models/group.model.js";
import { TaskSubmissionModel } from "./models/taskSubmission.model.js";
import { UserModel } from "./models/user.model.js";
import { createProofReviewer } from "./services/proofReviewer.service.js";

let logger = pino();

try {
  const environment = readEnvironment();
  logger = createLogger(environment);
  const enableSocial = environment.NODE_ENV !== "production";
  const reviewer = createProofReviewer(environment.AI_REVIEW_URL, environment.AI_REVIEW_TOKEN);
  const app = createApp(logger, { enableSocial, reviewer });
  const { HOST: host, PORT: port, MONGO_URI: mongoUri } = environment;

  await connectDatabase(mongoUri);
  if (enableSocial) {
    await Promise.all([UserModel.init(), GroupModel.init(), TaskSubmissionModel.init(), AppUsageEventModel.init()]);
  }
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
