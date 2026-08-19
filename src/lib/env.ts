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
});

const clientEnvSchema = z.object({
  NEXT_PUBLIC_FIREBASE_API_KEY: z.string().optional(),
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: z.string().optional(),
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: z.string().optional(),
});

export function validateEnv() {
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

  return {
    isServer,
    isValid: true,
  };
}
