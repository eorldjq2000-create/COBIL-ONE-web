import crypto from 'crypto';
import {
  PORTAL_PASSWORD_LIMITS,
  PORTAL_SCRYPT_DEFAULT,
  PORTAL_SCRYPT_LIMITS,
} from './portalConstants';
import { PortalError } from './portalEmail';

export interface StoredPortalCredential {
  v: number;
  algo: 'scrypt';
  N: number;
  r: number;
  p: number;
  keylen: number;
  salt: string; // base64
  hash: string; // base64
  cred_version?: number;
  updated_at?: string;
}

export interface PasswordValidationResult {
  valid: boolean;
  reason?: string;
}

export interface PasswordVerificationResult {
  ok: boolean;
  needsRehash: boolean;
}

export function validatePortalPassword(pw: unknown, email?: string): PasswordValidationResult {
  if (typeof pw !== 'string') return { valid: false, reason: 'TYPE_INVALID' };
  const normalized = pw.normalize('NFKC');

  if (email && typeof email === 'string') {
    const normEmail = email.trim().normalize('NFKC').toLowerCase();
    const atIdx = normEmail.indexOf('@');
    const localPart = atIdx !== -1 ? normEmail.slice(0, atIdx) : normEmail;
    const lowerPw = normalized.toLowerCase();
    if (lowerPw === normEmail || (localPart && lowerPw === localPart)) {
      return { valid: false, reason: 'EMAIL_MATCH_DISALLOWED' };
    }
  }

  const codePoints = Array.from(normalized);
  const len = codePoints.length;

  if (len < PORTAL_PASSWORD_LIMITS.minLength || len > PORTAL_PASSWORD_LIMITS.maxLength) {
    return { valid: false, reason: 'LENGTH_INVALID' };
  }
  for (const char of codePoints) {
    const code = char.codePointAt(0)!;
    if ((code >= 0x00 && code <= 0x1f) || code === 0x7f) {
      return { valid: false, reason: 'CONTROL_CHAR_DISALLOWED' };
    }
  }
  if (codePoints.every((c) => c === codePoints[0])) {
    return { valid: false, reason: 'REPEATED_CHARS_DISALLOWED' };
  }
  return { valid: true };
}

export function assertValidPortalPassword(pw: unknown, email?: string): void {
  const result = validatePortalPassword(pw, email);
  if (!result.valid) {
    throw new PortalError(`Password validation failed: ${result.reason}`, 'PASSWORD_INVALID', 400);
  }
}

function runScrypt(
  pwBuf: Buffer,
  saltBuf: Buffer,
  keylen: number,
  opts: { N: number; r: number; p: number; maxmem: number }
): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(pwBuf, saltBuf, keylen, opts, (err, derived) =>
      err ? reject(err) : resolve(derived)
    );
  });
}

export async function hashPortalPassword(pw: string): Promise<StoredPortalCredential> {
  if (typeof pw !== 'string') {
    throw new PortalError('Password must be a string', 'PASSWORD_INVALID', 400);
  }
  const normalized = pw.normalize('NFKC');
  if (Array.from(normalized).length > PORTAL_PASSWORD_LIMITS.maxLength) {
    throw new PortalError('Password exceeds maximum allowed length', 'PASSWORD_INVALID', 400);
  }
  const saltBuf = crypto.randomBytes(PORTAL_SCRYPT_DEFAULT.saltBytes);
  const derivedKey = await runScrypt(
    Buffer.from(normalized, 'utf8'),
    saltBuf,
    PORTAL_SCRYPT_DEFAULT.keylen,
    {
      N: PORTAL_SCRYPT_DEFAULT.N,
      r: PORTAL_SCRYPT_DEFAULT.r,
      p: PORTAL_SCRYPT_DEFAULT.p,
      maxmem: PORTAL_SCRYPT_DEFAULT.maxmem,
    }
  );
  return {
    v: PORTAL_SCRYPT_DEFAULT.v,
    algo: PORTAL_SCRYPT_DEFAULT.algo,
    N: PORTAL_SCRYPT_DEFAULT.N,
    r: PORTAL_SCRYPT_DEFAULT.r,
    p: PORTAL_SCRYPT_DEFAULT.p,
    keylen: PORTAL_SCRYPT_DEFAULT.keylen,
    salt: saltBuf.toString('base64'),
    hash: derivedKey.toString('base64'),
    cred_version: 1,
    updated_at: new Date().toISOString(),
  };
}

export async function verifyPortalPassword(
  pw: string,
  stored: StoredPortalCredential
): Promise<PasswordVerificationResult> {
  if (typeof pw !== 'string' || Array.from(pw.normalize('NFKC')).length > PORTAL_PASSWORD_LIMITS.maxLength) {
    throw new PortalError('Password exceeds maximum allowed length', 'PASSWORD_INVALID', 400);
  }
  if (
    !stored ||
    stored.algo !== 'scrypt' ||
    stored.v !== 1 ||
    !stored.salt ||
    !stored.hash ||
    stored.keylen !== PORTAL_SCRYPT_LIMITS.expectedKeylen ||
    stored.N > PORTAL_SCRYPT_LIMITS.maxN ||
    stored.N <= 0 ||
    (stored.N & (stored.N - 1)) !== 0 ||
    stored.r > PORTAL_SCRYPT_LIMITS.maxR ||
    stored.r <= 0 ||
    stored.p > PORTAL_SCRYPT_LIMITS.maxP ||
    stored.p <= 0
  ) {
    throw new PortalError('Stored credential parameter exceeds safety limit or is invalid', 'CRED_INVALID', 500);
  }
  const saltBuf = Buffer.from(stored.salt, 'base64');
  if (saltBuf.length !== PORTAL_SCRYPT_LIMITS.expectedSaltBytes) {
    throw new PortalError('Stored credential salt size is invalid', 'CRED_INVALID', 500);
  }
  const normalized = pw.normalize('NFKC');
  const derivedKey = await runScrypt(
    Buffer.from(normalized, 'utf8'),
    saltBuf,
    stored.keylen,
    {
      N: stored.N,
      r: stored.r,
      p: stored.p,
      maxmem: PORTAL_SCRYPT_DEFAULT.maxmem,
    }
  );
  const expectedKey = Buffer.from(stored.hash, 'base64');
  if (derivedKey.length !== expectedKey.length) return { ok: false, needsRehash: false };
  const ok = crypto.timingSafeEqual(derivedKey, expectedKey);
  const isBelowLowerBound =
    stored.N < PORTAL_SCRYPT_DEFAULT.N ||
    stored.r < PORTAL_SCRYPT_DEFAULT.r ||
    stored.p < PORTAL_SCRYPT_DEFAULT.p;
  return { ok, needsRehash: ok && isBelowLowerBound };
}

const STATIC_DUMMY_SALT = Buffer.alloc(16, 0x42);

export async function fakeVerifyPortalPassword(): Promise<PasswordVerificationResult> {
  await runScrypt(Buffer.from('DummyPassword123!', 'utf8'), STATIC_DUMMY_SALT, PORTAL_SCRYPT_DEFAULT.keylen, {
    N: PORTAL_SCRYPT_DEFAULT.N,
    r: PORTAL_SCRYPT_DEFAULT.r,
    p: PORTAL_SCRYPT_DEFAULT.p,
    maxmem: PORTAL_SCRYPT_DEFAULT.maxmem,
  });
  return { ok: false, needsRehash: false };
}
