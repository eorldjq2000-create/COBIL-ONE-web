import { createHash, randomBytes, timingSafeEqual } from 'crypto';

export const API_KEY_RE = /^cbk_([0-9a-f]{16})_([A-Za-z0-9_-]{43})$/;

export interface GeneratedApiKey {
  keyId: string;
  token: string;
  hash: string;
  last4: string;
}

export function hashApiKey(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function parseApiKey(token: string): string | null {
  if (typeof token !== 'string') return null;
  const match = API_KEY_RE.exec(token);
  return match ? match[1] : null;
}

export function hashesEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function generateApiKey(): GeneratedApiKey {
  const keyId = randomBytes(8).toString('hex');
  const secret = randomBytes(32).toString('base64url');
  const token = `cbk_${keyId}_${secret}`;
  const hash = hashApiKey(token);
  const last4 = token.slice(-4);
  return { keyId, token, hash, last4 };
}
