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
import { SessionModel } from "./models/session.model.js";
import { AuthNonceModel } from "./models/authNonce.model.js";
import { googleVerifier } from "./services/auth.service.js";
import { createProofReviewer } from "./services/proofReviewer.service.js";
import { PushJobModel, PushTokenModel } from "./models/push.model.js";
import { startPushWorker } from "./services/push.service.js";
import { createAssistant } from "./services/assistant.service.js";
import { AssistantActionModel } from "./models/assistantAction.model.js";

let logger = pino();
let startupStage = "configuration";
let listenPort: number | undefined;

try {
  const environment = readEnvironment();
  logger = createLogger(environment);
  const {
    AZURE_OPENAI_ENDPOINT: endpoint,
    AZURE_OPENAI_API_KEY: apiKey,
    AZURE_OPENAI_DEPLOYMENT: deployment,
    AZURE_OPENAI_AGENT_DEPLOYMENT: agentDeployment,
  } = environment;
  const reviewer =
    endpoint && apiKey && deployment ? createProofReviewer({ endpoint, apiKey, deployment }, logger) : undefined;
  if (!reviewer) logger.warn("AI proof review disabled");
  const assistant =
    endpoint && apiKey && agentDeployment
      ? createAssistant({ endpoint, apiKey, deployment: agentDeployment }, logger)
      : undefined;
  if (!assistant) logger.warn("Helper assistant disabled");
  const app = createApp(logger, {
    reviewer,
    assistant,
    verifyGoogle: googleVerifier(environment.GOOGLE_WEB_CLIENT_ID),
    trustProxyIp: environment.NODE_ENV === "production" ? environment.TRUST_PROXY_IP : undefined,
  });
  const { HOST: host, PORT: port, MONGO_URI: mongoUri } = environment;
  listenPort = port;

  startupStage = "database connection";
  await connectDatabase(mongoUri);
  startupStage = "database indexes";
  await Promise.all([
    UserModel.init(),
    GroupModel.init(),
    TaskSubmissionModel.init(),
    AppUsageEventModel.init(),
    SessionModel.init(),
    AuthNonceModel.init(),
    AssistantActionModel.init(),
    PushJobModel.init(),
    PushTokenModel.init(),
  ]);
  startPushWorker();
  startupStage = "HTTP listener";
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
  const code = error instanceof Error && "code" in error ? error.code : undefined;
  logger.error(
    { stage: startupStage, errorName: error instanceof Error ? error.name : "UnknownError", code },
    code === "EADDRINUSE"
      ? `Backend startup failed: port ${listenPort} is already in use. Stop the previous backend before starting another instance.`
      : "Backend startup failed",
  );
  try {
    await disconnectDatabase();
  } catch {
    logger.error("Could not close the MongoDB connection");
  }
}
