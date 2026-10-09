import crypto from 'crypto';
import {
  PORTAL_INVITE_CONSTANTS,
  isPortalAllowedHost,
  resolvePortalLanguage,
} from './portalConstants';
import { PortalError } from './portalEmail';

/**
 * Validates 43-character base64url invite token according to §2-3, §9-C V11.
 * Strict: no trimming, rejects '=', '+', '/', and non-ASCII or homoglyph characters.
 */
export function isValidInviteToken(token: unknown): boolean {
  return (
    typeof token === 'string' &&
    PORTAL_INVITE_CONSTANTS.tokenRegex.test(token) &&
    token.length === PORTAL_INVITE_CONSTANTS.tokenLength
  );
}

export function assertValidInviteToken(token: unknown): asserts token is string {
  if (!isValidInviteToken(token)) {
    throw new PortalError('Invalid invite token format', 'INVITE_TOKEN_INVALID', 400);
  }
}

export function generateInviteToken(): string {
  return crypto.randomBytes(PORTAL_INVITE_CONSTANTS.tokenBytes).toString('base64url');
}

export function hashInviteToken(token: string): string {
  assertValidInviteToken(token);
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * Parses invite token from URL fragment string (#t=<token> or t=<token>).
 */
export function parseInviteTokenFromFragment(fragment: string): string {
  if (!fragment || typeof fragment !== 'string') {
    throw new PortalError('Missing invite token fragment', 'INVITE_TOKEN_INVALID', 400);
  }

  const cleanFragment = fragment.startsWith('#') ? fragment.slice(1) : fragment;
  const params = new URLSearchParams(cleanFragment);
  const token = params.get('t');

  assertValidInviteToken(token);
  return token;
}

export function generateConfirmCode(): string {
  const codeInt = crypto.randomInt(0, 1000000);
  return codeInt.toString().padStart(PORTAL_INVITE_CONSTANTS.codeLength, '0');
}

/**
 * Normalizes 6-digit confirmation code with NFKC (§9-B 7).
 * Allows full-width digits (e.g. １２３４５６ -> 123456).
 */
export function normalizeConfirmCode(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new PortalError('Confirmation code must be a string', 'INVITE_CODE_INVALID', 400);
  }

  const trimmed = raw.trim();
  const normalized = trimmed.normalize('NFKC');

  if (!PORTAL_INVITE_CONSTANTS.codeRegex.test(normalized)) {
    throw new PortalError('Confirmation code must be exactly 6 digits', 'INVITE_CODE_INVALID', 400);
  }

  return normalized;
}

export function hashConfirmCode(code: string): string {
  const normalized = normalizeConfirmCode(code);
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

export function verifyConfirmCode(inputCode: string, expectedHashHex: string): boolean {
  try {
    const inputHash = hashConfirmCode(inputCode);
    const a = Buffer.from(inputHash, 'hex');
    const b = Buffer.from(expectedHashHex, 'hex');

    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

/**
 * Builds customer portal invite link using server environment variable PUBLIC_APP_URL (§2-4, §9-B 11).
 * Validates protocol, host, absence of paths/queries/fragments.
 * Throws 500 CONFIG_PUBLIC_APP_URL on missing or invalid configuration.
 */
export function buildInviteLink(
  token: string,
  lang: string = 'ko',
  appUrl?: string
): string {
  assertValidInviteToken(token);

  const rawUrl = appUrl !== undefined ? appUrl : process.env.PUBLIC_APP_URL;
  if (!rawUrl || typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new PortalError('PUBLIC_APP_URL is not configured', 'CONFIG_PUBLIC_APP_URL', 500);
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new PortalError('Invalid PUBLIC_APP_URL format', 'CONFIG_PUBLIC_APP_URL', 500);
  }

  // Path, query, fragment checks (§2-4)
  if (parsed.pathname && parsed.pathname !== '/') {
    throw new PortalError('PUBLIC_APP_URL must not contain path', 'CONFIG_PUBLIC_APP_URL', 500);
  }
  if (parsed.search) {
    throw new PortalError('PUBLIC_APP_URL must not contain query', 'CONFIG_PUBLIC_APP_URL', 500);
  }
  if (parsed.hash) {
    throw new PortalError('PUBLIC_APP_URL must not contain fragment', 'CONFIG_PUBLIC_APP_URL', 500);
  }

  const vercelEnv = process.env.VERCEL_ENV || 'development';
  const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';

  if (parsed.protocol === 'http:') {
    if (vercelEnv === 'production' || !isLocal) {
      throw new PortalError('HTTP protocol is not allowed in production or non-localhost', 'CONFIG_PUBLIC_APP_URL', 500);
    }
  } else if (parsed.protocol !== 'https:') {
    throw new PortalError('PUBLIC_APP_URL must use https protocol', 'CONFIG_PUBLIC_APP_URL', 500);
  }

  if (!isPortalAllowedHost(parsed.hostname, vercelEnv)) {
    throw new PortalError('Host is not in PORTAL_ALLOWED_HOSTS', 'CONFIG_PUBLIC_APP_URL', 500);
  }

  const resolvedLang = resolvePortalLanguage(lang);
  return `${parsed.origin}/${resolvedLang}/portal/accept#t=${token}`;
}
