export const IMPERSONATION_SESSIONS_COLLECTION = 'ImpersonationSessions';
export const IMPERSONATION_GRANTS_COLLECTION = 'ImpersonationGrants';
export const SUPPORT_ACCESS_SESSIONS_COLLECTION = 'SupportAccessSessions';

export const IMPERSONATION_BLOCKED_PATTERNS: RegExp[] = [
  /\/api\/payroll(\/.*)?$/i,
  /\/api\/hr\/.*payroll(\/.*)?$/i,
  /\/api\/billing(\/.*)?$/i,
  /\/api\/payments(\/.*)?$/i,
  /\/api\/portone(\/.*)?$/i,
  /\/api\/.*\/export(\/.*)?$/i,
  /\/api\/audit(\/.*)?$/i,
  /\/api\/auth\/mfa(\/.*)?$/i,
  /\/api\/settings\/api-keys(\/.*)?$/i,
  /\/api\/settings\/rank-permissions(\/.*)?$/i,
  /\/api\/settings\/support-access(\/.*)?$/i,
  /\/api\/companies\/staff-modules(\/.*)?$/i,
  /\/api\/companies\/staff-update(\/.*)?$/i,
  /\/api\/companies\/approve-staff(\/.*)?$/i,
  /\/api\/auth\/session(\/.*)?$/i,
  /\/api\/auth\/leave-company(\/.*)?$/i,
  /\/api\/auth\/withdraw(\/.*)?$/i,
  /\/api\/auth\/recover-account(\/.*)?$/i,
];

export function isImpersonationBlockedRoute(pathname?: string): boolean {
  if (!pathname) return false;
  const normalized = pathname.split('?')[0].replace(/\/+$/, '') || '/';
  return IMPERSONATION_BLOCKED_PATTERNS.some((pattern) => pattern.test(normalized));
}

export function isReadOnlyMethod(method?: string): boolean {
  const m = (method || '').toUpperCase();
  return m === 'GET' || m === 'HEAD';
}
