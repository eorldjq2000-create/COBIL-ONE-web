import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import * as jose from 'jose';
import type { AuthUser } from './types';

const LOCAL_ISSUER = 'cobil-local-auth';
const LOCAL_AUDIENCE = 'cobil-local';
const LOCAL_TTL_SECONDS = 12 * 60 * 60;

function getSessionSecretBytes(): Uint8Array {
  const secret = process.env.LOCAL_SESSION_SECRET?.trim();
  if (!secret || secret.length < 16) {
    throw new Error('LOCAL_SESSION_SECRET 환경변수가 설정되지 않았습니다');
  }
  return new TextEncoder().encode(secret);
}

/** Hashes a password with a per-user 16-byte random salt via Node scrypt. */
export function hashLocalPassword(password: string): string {
  const saltHex = randomBytes(16).toString('hex');
  const hashHex = scryptSync(password, saltHex, 64).toString('hex');
  return `scrypt$${saltHex}$${hashHex}`;
}

/** Constant-time verification of a password against a stored `scrypt$salt$hash` string. */
export function verifyLocalPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, saltHex, hashHex] = parts;
  if (!saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = scryptSync(password, saltHex, expected.length);
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

/** Generates a 16-character offline recovery code (`XXXX-XXXX-XXXX-XXXX`). */
export function generateRecoveryCode(): string {
  const hex = randomBytes(8).toString('hex').toUpperCase();
  return `${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}`;
}

/** Issues an HS256 JWT access token for local standalone desktop authentication. */
export async function signLocalAccessToken(
  account: { id: string; email: string },
  options?: { aal?: 'aal1' | 'aal2'; jti?: string },
): Promise<{ token: string; expiresAt: number; expiresIn: number }> {
  const nowSec = Math.floor(Date.now() / 1000);
  const expiresAt = nowSec + LOCAL_TTL_SECONDS;
  const builder = new jose.SignJWT({
    email: account.email,
    role: 'authenticated',
    aal: options?.aal ?? 'aal2',
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(account.id)
    .setIssuer(LOCAL_ISSUER)
    .setAudience(LOCAL_AUDIENCE)
    .setIssuedAt(nowSec)
    .setExpirationTime(expiresAt);
  if (options?.jti) builder.setJti(options.jti);
  const token = await builder.sign(getSessionSecretBytes());
  return { token, expiresAt, expiresIn: LOCAL_TTL_SECONDS };
}

/** Verifies a local HS256 JWT access token against `LOCAL_SESSION_SECRET`. */
export async function verifyLocalAccessToken(token: string): Promise<AuthUser> {
  const { payload } = await jose.jwtVerify(token, getSessionSecretBytes(), {
    algorithms: ['HS256'],
    issuer: LOCAL_ISSUER,
    audience: LOCAL_AUDIENCE,
    requiredClaims: ['exp', 'sub', 'iss', 'aud'],
  });
  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('토큰에 유효한 사용자 ID(sub)가 없습니다');
  }
  return {
    id: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : undefined,
    role: typeof payload.role === 'string' ? payload.role : undefined,
    payload: payload as Record<string, unknown>,
  };
}
