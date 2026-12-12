import { z } from "zod";

const environmentSchema = z
  .object({
    MONGO_URI: z
      .string()
      .trim()
      .regex(/^mongodb(?:\+srv)?:\/\/\S+$/, "Expected a MongoDB connection URI"),
    HOST: z.string().trim().min(1).default("0.0.0.0"),
    PORT: z.string().regex(/^\d+$/).transform(Number).pipe(z.int().min(1).max(65535)).prefault("8080"),
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    LOG_LEVEL: z.enum(["trace", "debug", "info", "warn", "error", "fatal", "silent"]).default("info"),
    AZURE_OPENAI_ENDPOINT: z.url({ protocol: /^https$/ }).optional(),
    AZURE_OPENAI_API_KEY: z.string().min(1).optional(),
    AZURE_OPENAI_DEPLOYMENT: z.string().min(1).optional(),
    AZURE_OPENAI_AGENT_DEPLOYMENT: z.string().min(1).optional(),
    GOOGLE_WEB_CLIENT_ID: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/),
    TRUST_PROXY_IP: z.union([z.ipv4(), z.ipv6()]).optional(),
  })
  .refine((value) => value.NODE_ENV !== "production" || value.TRUST_PROXY_IP !== undefined, {
    path: ["TRUST_PROXY_IP"],
    message: "A trusted HTTPS reverse proxy address is required in production",
  });

export type Environment = z.infer<typeof environmentSchema>;

export function readEnvironment(): Environment {
  const result = environmentSchema.safeParse(process.env);

  if (!result.success) {
    const issues = result.error.issues.map(({ path, message }) => `${path.join(".")}: ${message}`);
    throw new Error(`Invalid environment configuration: ${issues.join(", ")}`);
  }

  return result.data;
}
