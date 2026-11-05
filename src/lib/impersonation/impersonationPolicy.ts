export const IMPERSONATION_SESSIONS_COLLECTION = 'ImpersonationSessions';
export const IMPERSONATION_GRANTS_COLLECTION = 'ImpersonationGrants';
export const SUPPORT_ACCESS_SESSIONS_COLLECTION = 'SupportAccessSessions';

export const IMPERSONATION_BLOCKED_PATTERNS: RegExp[] = [
  /\/payroll(\/.*)?$/i,
  /\/hr\/.*payroll/i,
  /\/rrn(\/.*)?$/i,
  /\/resident(\/.*)?$/i,
  /\/mfa(\/.*)?$/i,
  /\/api-keys(\/.*)?$/i,
  /\/secret(\/.*)?$/i,
  /\/rank-permissions(\/.*)?$/i,
  /\/costing\/runs\/.*\/export(\/.*)?$/i,
];

export const IMPERSONATION_ALLOWED_PATTERNS: RegExp[] = [
  /\/api\/dashboard(\/.*)?$/i,
  /\/api\/finance\/initial-data(\/.*)?$/i,
  /\/api\/finance\/(vat|fixed-assets|journal-entries|journal|ledger|statements)(\/.*)?$/i,
  /\/api\/analytics(\/.*)?$/i,
  /\/api\/inventory(\/.*)?$/i,
  /\/api\/logistics(\/.*)?$/i,
  /\/api\/warehouse(\/.*)?$/i,
  /\/api\/production(\/.*)?$/i,
  /\/api\/mrp(\/.*)?$/i,
  /\/api\/sales(\/.*)?$/i,
  /\/api\/scm(\/.*)?$/i,
  /\/api\/qms(\/.*)?$/i,
  /\/api\/service(\/.*)?$/i,
  /\/api\/helpdesk(\/.*)?$/i,
  /\/api\/approval(\/.*)?$/i,
  /\/api\/company(\/.*)?$/i,
  /\/api\/companies(\/.*)?$/i,
  /\/api\/health(\/.*)?$/i,
];

export function isImpersonationAllowedRoute(pathname?: string): boolean {
  if (!pathname) return false;
  const normalized = pathname.split('?')[0].replace(/\/+$/, '') || '/';
  if (IMPERSONATION_BLOCKED_PATTERNS.some((pattern) => pattern.test(normalized))) {
    return false;
  }
  return IMPERSONATION_ALLOWED_PATTERNS.some((pattern) => pattern.test(normalized));
}

export function isImpersonationBlockedRoute(pathname?: string): boolean {
  return !isImpersonationAllowedRoute(pathname);
}

export function isReadOnlyMethod(method?: string): boolean {
  const m = (method || '').toUpperCase();
  return m === 'GET' || m === 'HEAD';
}
