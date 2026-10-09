/**
 * Customer Inquiry Portal Security Constants (§2-4, §2-5, §2-6, F12, F13, §9-B, §9-C)
 */

export const PORTAL_ALLOWED_HOSTS = {
  production: ['cobilone.cobil.kr'],
  previewSuffix: '.vercel.app',
  development: ['localhost', '127.0.0.1'],
} as const;

export function isPortalAllowedHost(
  hostname: string,
  vercelEnv: string = process.env.VERCEL_ENV || 'development'
): boolean {
  const host = hostname.toLowerCase();

  if (vercelEnv === 'production') {
    return PORTAL_ALLOWED_HOSTS.production.includes(host as 'cobilone.cobil.kr');
  }

  if (vercelEnv === 'preview') {
    return host.endsWith(PORTAL_ALLOWED_HOSTS.previewSuffix);
  }

  // development, test, or local fallback
  if (PORTAL_ALLOWED_HOSTS.development.some((allowed) => host === allowed || host.startsWith('localhost:'))) {
    return true;
  }

  if (PORTAL_ALLOWED_HOSTS.production.includes(host as 'cobilone.cobil.kr')) {
    return true;
  }

  if (host.endsWith(PORTAL_ALLOWED_HOSTS.previewSuffix)) {
    return true;
  }

  return false;
}

export const PORTAL_SUPPORTED_LANGUAGES = ['ko', 'en', 'ja', 'zh'] as const;
export type PortalLanguage = (typeof PORTAL_SUPPORTED_LANGUAGES)[number];
export const DEFAULT_PORTAL_LANGUAGE: PortalLanguage = 'ko';

export function resolvePortalLanguage(lang?: string | null): PortalLanguage {
  if (lang && (PORTAL_SUPPORTED_LANGUAGES as readonly string[]).includes(lang)) {
    return lang as PortalLanguage;
  }
  return DEFAULT_PORTAL_LANGUAGE;
}

export const PORTAL_SCRYPT_DEFAULT = {
  v: 1,
  algo: 'scrypt',
  N: 32768, // 2^15
  r: 8,
  p: 3,
  keylen: 32,
  saltBytes: 16,
  maxmem: 64 * 1024 * 1024, // 64 MiB
} as const;

export const PORTAL_SCRYPT_LIMITS = {
  maxN: 131072, // 2^17
  maxR: 16,
  maxP: 4,
  expectedKeylen: 32,
  expectedSaltBytes: 16,
  maxmem: 64 * 1024 * 1024,
} as const;

export const PORTAL_PASSWORD_LIMITS = {
  minLength: 10,
  maxLength: 128,
} as const;

export const PORTAL_EMAIL_MAX_LENGTH = 254;

export const PORTAL_INVITE_CONSTANTS = {
  tokenBytes: 32,
  tokenLength: 43,
  tokenRegex: /^[A-Za-z0-9_-]{43}$/,
  codeLength: 6,
  codeRegex: /^\d{6}$/,
  expiresDays: 7,
  expiresMs: 7 * 24 * 60 * 60 * 1000,
  emailLeaseHours: 24,
  emailLeaseMs: 24 * 60 * 60 * 1000,
  emailReserveMinutes: 2,
  emailReserveMs: 2 * 60 * 1000,
  maxReserveAttempts: 3,
} as const;

export const PORTAL_QUERY_LIMITS = {
  maxQueryLength: 2048,
  maxCursorLength: 200,
  maxPathIdLength: 128,
  pathIdRegex: /^[A-Za-z0-9_-]{1,128}$/,
  maxBodyBytes: 16 * 1024,
} as const;

export const PORTAL_SCOPE_KEYS = [
  'clientid',
  'companycode',
  'cc',
  'clientname',
  'uid',
] as const;

export type PortalScopeKey = (typeof PORTAL_SCOPE_KEYS)[number];
