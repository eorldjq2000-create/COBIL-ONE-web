import { RankWeight, RankType } from '@/constants/rankWeight';

export const MFA_MANDATORY_MIN_WEIGHT = 80; // 사장님 2026-10-01: 지점장부터

export const EMAIL_UNVERIFIED_ALLOWED_PATHS = [
  '/api/auth/session',
  '/api/auth/logout',
  '/api/auth/recover-account',
] as const;

export const MFA_PENDING_ALLOWED_PATHS = [
  '/api/auth/session',
  '/api/auth/logout',
  '/api/auth/recover-account',
  '/api/auth/mfa/verify-login',
  '/api/auth/mfa/verify-backup-code',
  '/api/auth/mfa/setup',
  '/api/auth/mfa/verify-and-enroll',
] as const;

export type AccessGateFailure =
  | { error: 'EMAIL_NOT_VERIFIED' | 'MFA_ENROLL_REQUIRED'; status: 403 }
  | { error: 'MFA_REQUIRED'; status: 401 };

function normalizePath(pathname?: string): string {
  if (!pathname) return '';
  return pathname.replace(/\/+$/, '') || '/';
}

export function isEmailUnverifiedAllowedPath(pathname?: string): boolean {
  if (!pathname) return false;
  const normalized = normalizePath(pathname);
  return EMAIL_UNVERIFIED_ALLOWED_PATHS.some((path) => normalizePath(path) === normalized);
}

export function isMfaPendingAllowedPath(pathname?: string): boolean {
  if (!pathname) return false;
  const normalized = normalizePath(pathname);
  return MFA_PENDING_ALLOWED_PATHS.some((path) => normalizePath(path) === normalized);
}

export function isMfaMandatory(
  user?: { role?: string | null; rank?: string | null } | null
): boolean {
  if (!user) return false;
  if (user.role === 'master') return true;
  if (!user.rank) return false;
  const weight = RankWeight[user.rank as RankType] ?? 0;
  return weight >= MFA_MANDATORY_MIN_WEIGHT;
}

export function isMfaSatisfied(
  decoded?: { mfa_auth_time?: unknown; auth_time?: unknown; [key: string]: unknown } | null,
  user?: { mfa_enabled?: boolean; [key: string]: unknown } | null
): boolean {
  if (user?.mfa_enabled !== true) {
    return true;
  }
  if (!decoded) {
    return false;
  }
  const mfaAuthTime = decoded.mfa_auth_time;
  const authTime = decoded.auth_time;
  return (
    typeof mfaAuthTime === 'number' &&
    typeof authTime === 'number' &&
    mfaAuthTime === authTime
  );
}

export function accessGate(
  decoded?: { email_verified?: unknown; mfa_auth_time?: unknown; auth_time?: unknown; [key: string]: unknown } | null,
  user?: { role?: string | null; rank?: string | null; mfa_enabled?: boolean; [key: string]: unknown } | null,
  pathname?: string
): AccessGateFailure | null {
  if (decoded?.email_verified !== true && !isEmailUnverifiedAllowedPath(pathname)) {
    return { error: 'EMAIL_NOT_VERIFIED', status: 403 };
  }
  if (isMfaPendingAllowedPath(pathname)) {
    return null;
  }
  if (user?.mfa_enabled !== true && isMfaMandatory(user)) {
    return { error: 'MFA_ENROLL_REQUIRED', status: 403 };
  }
  if (!isMfaSatisfied(decoded, user)) {
    return { error: 'MFA_REQUIRED', status: 401 };
  }
  return null;
}

// 개인정보(직원·급여·평가·재무·설정·사번) 열람·처리 권한 — 고시 제6조제2항 대상. 사장님 2026-10-06 카드 1 A.
export const MFA_PII_PERMISSION_KEYS = [
  'canViewHR',
  'canViewAllPayroll',
  'canViewEvaluations',
  'canViewFinance',
  'canManageSettings',
  'canManageEmployeeId',
] as const;
export type MfaPiiPermissionKey = typeof MFA_PII_PERMISSION_KEYS[number];
export function isMfaMandatoryForPii(has: (key: MfaPiiPermissionKey) => boolean): boolean {
  return MFA_PII_PERMISSION_KEYS.some((k) => has(k));
}

