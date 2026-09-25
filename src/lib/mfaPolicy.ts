import { RankWeight, RankType } from '@/constants/rankWeight';

export const MFA_PENDING_ALLOWED_PATHS = [
  '/api/auth/session',
  '/api/auth/logout',
  '/api/auth/recover-account',
  '/api/auth/mfa/verify-login',
  '/api/auth/mfa/verify-backup-code',
  '/api/auth/mfa/setup',
  '/api/auth/mfa/verify-and-enroll',
] as const;

export function isMfaMandatory(
  user?: { role?: string | null; rank?: string | null } | null
): boolean {
  if (!user) return false;
  if (user.role === 'master') return true;
  if (!user.rank) return false;
  const weight = RankWeight[user.rank as RankType] ?? 0;
  return weight >= 90;
}

export function isMfaPendingAllowedPath(pathname: string): boolean {
  if (!pathname) return false;
  const normalized = pathname.replace(/\/+$/, '') || '/';
  return MFA_PENDING_ALLOWED_PATHS.some((path) => {
    const normalizedAllowed = path.replace(/\/+$/, '') || '/';
    return normalized === normalizedAllowed;
  });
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
