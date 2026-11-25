import {
  createHash,
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';
import { generateKeyPair, jwtVerify, SignJWT, type KeyLike } from 'jose';
import type { LicensePlan, SalesChannel } from './types.js';

export const OFFLINE_TICKET_TTL_SECONDS = 48 * 3600;
const DEFAULT_ISSUER = 'cobil-license-server';
const DEFAULT_AUDIENCE = 'cobil-desktop';
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export interface OfflineSigningKeys {
  privateKey: KeyLike;
  publicKey: KeyLike;
}

export interface OfflineTicketClaims {
  sub: string;
  iss?: string;
  aud?: string;
  session_version: number;
  device_fingerprint: string;
  license_expires_at: string;
  plan: LicensePlan;
  sales_channel: SalesChannel | null;
}

export interface VerifiedOfflineTicket extends OfflineTicketClaims {
  exp: number;
  iat: number;
}

export async function generateOfflineSigningKeys(): Promise<OfflineSigningKeys> {
  const { privateKey, publicKey } = await generateKeyPair('EdDSA', { crv: 'Ed25519' });
  return { privateKey, publicKey };
}

export async function signOfflineTicket(
  claims: OfflineTicketClaims,
  privateKey: KeyLike,
  nowMs = Date.now(),
): Promise<string> {
  const iat = Math.floor(nowMs / 1000);
  const exp = iat + OFFLINE_TICKET_TTL_SECONDS;
  return new SignJWT({
    session_version: claims.session_version,
    device_fingerprint: claims.device_fingerprint,
    license_expires_at: claims.license_expires_at,
    plan: claims.plan,
    sales_channel: claims.sales_channel,
  })
    .setProtectedHeader({ alg: 'EdDSA' })
    .setSubject(claims.sub)
    .setIssuer(claims.iss ?? DEFAULT_ISSUER)
    .setAudience(claims.aud ?? DEFAULT_AUDIENCE)
    .setIssuedAt(iat)
    .setExpirationTime(exp)
    .sign(privateKey);
}

export async function verifyOfflineTicket(
  token: string,
  publicKey: KeyLike,
  options?: { nowMs?: number; iss?: string; aud?: string },
): Promise<VerifiedOfflineTicket> {
  const { payload } = await jwtVerify(token, publicKey, {
    issuer: options?.iss ?? DEFAULT_ISSUER,
    audience: options?.aud ?? DEFAULT_AUDIENCE,
    currentDate: options?.nowMs !== undefined ? new Date(options.nowMs) : undefined,
  });
  if (
    typeof payload.sub !== 'string' ||
    typeof payload.session_version !== 'number' ||
    typeof payload.device_fingerprint !== 'string' ||
    typeof payload.license_expires_at !== 'string' ||
    (payload.plan !== 'TRIAL_14D' && payload.plan !== 'LICENSE_3Y')
  ) {
    throw new Error('Malformed offline ticket claims');
  }
  return {
    sub: payload.sub,
    iss: typeof payload.iss === 'string' ? payload.iss : DEFAULT_ISSUER,
    aud: typeof payload.aud === 'string' ? payload.aud : DEFAULT_AUDIENCE,
    session_version: payload.session_version,
    device_fingerprint: payload.device_fingerprint,
    license_expires_at: payload.license_expires_at,
    plan: payload.plan,
    sales_channel: (payload.sales_channel as SalesChannel | null) ?? null,
    exp: payload.exp ?? 0,
    iat: payload.iat ?? 0,
  };
}

export function decodeBase32(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[\s=-]+/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) throw new Error('Invalid base32 character');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function hotpAtStep(secretBuf: Buffer, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step), 0);
  const hmac = createHmac('sha1', secretBuf).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

export function generateTotp(secretBase32: string, timeMs = Date.now()): string {
  const step = Math.floor(timeMs / 1000 / 30);
  return hotpAtStep(decodeBase32(secretBase32), step);
}

export function verifyTotp(
  secretBase32: string,
  code: string,
  timeMs = Date.now(),
): { valid: boolean; matchedStep: number | null } {
  if (!/^\d{6}$/.test(code)) return { valid: false, matchedStep: null };
  const secretBuf = decodeBase32(secretBase32);
  const currentStep = Math.floor(timeMs / 1000 / 30);
  const codeBuf = Buffer.from(code, 'utf8');
  let matchedStep: number | null = null;
  for (const delta of [-1, 0, 1]) {
    const step = currentStep + delta;
    if (step < 0) continue;
    const expectedBuf = Buffer.from(hotpAtStep(secretBuf, step), 'utf8');
    if (timingSafeEqual(codeBuf, expectedBuf) && matchedStep === null) {
      matchedStep = step;
    }
  }
  return { valid: matchedStep !== null, matchedStep };
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

export function hashSecretScrypt(secret: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(secret, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifySecretScrypt(secret: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const actualBuf = scryptSync(secret, salt, 64);
  if (expectedBuf.length !== actualBuf.length) return false;
  return timingSafeEqual(actualBuf, expectedBuf);
}

export function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}
