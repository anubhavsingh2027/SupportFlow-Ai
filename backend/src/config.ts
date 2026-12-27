import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().default(8000),
  CLIENT_URL: z.string().url().default("http://localhost:5173"),
  MONGODB_URI: z.string().default("mongodb://localhost:27017/supportflow"),
  REDIS_URL: z.string().default("redis://localhost:6379"),
  QUEUE_REDIS_URL: z.string().default("redis://localhost:6379"),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  ACCESS_TOKEN_EXPIRY: z.string().default("15m"),
  REFRESH_TOKEN_EXPIRY: z.string().default("7d"),
  AI_SERVICE_URL: z.string().url().default("http://localhost:8001"),
  INTERNAL_SERVICE_SECRET: z.string().min(24),
});

export const env = envSchema.parse({
  ...process.env,
  JWT_ACCESS_SECRET:
    process.env.JWT_ACCESS_SECRET ??
    "development-access-secret-change-before-production",
  JWT_REFRESH_SECRET:
    process.env.JWT_REFRESH_SECRET ??
    "development-refresh-secret-change-before-production",
  INTERNAL_SERVICE_SECRET:
    process.env.INTERNAL_SERVICE_SECRET ??
    "development-internal-service-secret",
});
