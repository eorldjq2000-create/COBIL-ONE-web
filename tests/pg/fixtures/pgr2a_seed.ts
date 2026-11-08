import { Client } from 'pg';
import crypto from 'node:crypto';
import * as jose from 'jose';

export interface PlatformOperatorSeed {
  operatorActiveId: string;
  operatorActiveAuthUserId: string;
  operatorSuspendedId: string;
  operatorSuspendedAuthUserId: string;
}

let testPrivateKey: jose.KeyLike | null = null;
let testPublicKeyPem: string | null = null;
const testIssuer = 'https://auth.cobil.test';
const testAudience = 'authenticated';

export async function setupAuthEnv(): Promise<void> {
  if (!testPrivateKey) {
    const { publicKey, privateKey } = await jose.generateKeyPair('RS256');
    testPrivateKey = privateKey;
    testPublicKeyPem = await jose.exportSPKI(publicKey);
  }
  process.env.AUTH_PUBLIC_KEY_PEM = testPublicKeyPem!;
  process.env.SUPABASE_JWT_ISSUER = testIssuer;
  process.env.SUPABASE_JWT_AUD = testAudience;
}

export async function createTestToken(
  authUserId: string,
  extraPayload: Record<string, unknown> = {}
): Promise<string> {
  await setupAuthEnv();
  return new jose.SignJWT({ aal: 'aal2', ...extraPayload })
    .setProtectedHeader({ alg: 'RS256' })
    .setSubject(authUserId)
    .setAudience(testAudience)
    .setIssuer(testIssuer)
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(testPrivateKey!);
}

export async function seedPlatformOperators(client: Client): Promise<PlatformOperatorSeed> {
  const operatorActiveId = crypto.randomUUID();
  const operatorActiveAuthUserId = crypto.randomUUID();
  const operatorSuspendedId = crypto.randomUUID();
  const operatorSuspendedAuthUserId = crypto.randomUUID();

  await client.query(
    `INSERT INTO app.platform_operator (id, auth_user_id, display_name, status)
     VALUES ($1, $2, '운영자-활성', 'ACTIVE'),
            ($3, $4, '운영자-정지', 'SUSPENDED')`,
    [
      operatorActiveId,
      operatorActiveAuthUserId,
      operatorSuspendedId,
      operatorSuspendedAuthUserId,
    ]
  );

  return {
    operatorActiveId,
    operatorActiveAuthUserId,
    operatorSuspendedId,
    operatorSuspendedAuthUserId,
  };
}
