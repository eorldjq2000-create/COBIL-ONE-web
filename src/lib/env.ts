import { z } from "zod";

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  FIREBASE_PROJECT_ID: z.string().min(1).optional(),
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: z.string().min(1).optional(),
  FIREBASE_CLIENT_EMAIL: z.string().optional(),
  FIREBASE_PRIVATE_KEY: z.string().optional(),
  VAT_ENCRYPTION_SECRET: z.string().min(32),
  CARRIER_ENCRYPTION_SECRET: z.string().min(32),
  MFA_ENCRYPTION_SECRET: z.string().min(32),
  PORTONE_API_SECRET: z.string().optional(),
  PORTONE_WEBHOOK_SECRET: z.string().optional(),
  UPSTASH_REDIS_REST_URL: z.string().url().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(1).optional(),
  DATABASE_URL: z.string().optional(),
  CRON_SECRET: z.string().optional(),
});

const clientEnvSchema = z.object({
  NEXT_PUBLIC_FIREBASE_API_KEY: z.string().optional(),
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: z.string().optional(),
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: z.string().optional(),
  NEXT_PUBLIC_SITE_URL: z.string().optional(),
  NEXT_PUBLIC_PORTONE_STORE_ID: z.string().optional(),
  NEXT_PUBLIC_PORTONE_CHANNEL_KEY: z.string().optional(),
});

let isEnvValidated = false;

export function validateEnv() {
  if (isEnvValidated) return { isValid: true };

  // 정적 빌드 프리렌더링 단계(phase-production-build)에서는 런타임 시크릿 미주입 상태이므로 스킵
  if (process.env.NEXT_PHASE === "phase-production-build") {
    return { isServer: true, isValid: true, isBuildPhase: true };
  }

  const isServer = typeof window === "undefined";

  if (isServer) {
    const parsedServer = serverEnvSchema.safeParse(process.env);
    if (!parsedServer.success) {
      console.error("❌ [ENV_VALIDATION_ERROR] Invalid server environment variables:", parsedServer.error.format());
      if (process.env.NODE_ENV === "production") {
        throw new Error("Invalid server environment configuration");
      }
    }
  }

  const parsedClient = clientEnvSchema.safeParse(process.env);
  if (!parsedClient.success) {
    console.error("❌ [ENV_VALIDATION_ERROR] Invalid client environment variables:", parsedClient.error.format());
  }

  isEnvValidated = true;
  return {
    isServer,
    isValid: true,
  };
}

// Auto-run validation once on initial module import (runtime only)
if (typeof process !== "undefined" && process.env && process.env.NEXT_PHASE !== "phase-production-build") {
  validateEnv();
}
