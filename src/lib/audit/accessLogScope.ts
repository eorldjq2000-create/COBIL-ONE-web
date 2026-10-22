import { NextRequest } from 'next/server';

export const LOGGED_PATH_PREFIXES = [
  '/api/hr',
  '/api/companies/approve-staff',
  '/api/companies/staff-modules',
  '/api/companies/staff-update',
  '/api/settings/rank-permissions',
  '/api/settings/backups',
  '/api/approval',
  '/api/crm',
  '/api/sales/crm',
  '/api/scm/clients',
  '/api/v1/clients',
  '/api/finance/expenses',
  '/api/finance/quick-expense',
  '/api/finance/cards',
  '/api/finance/bank',
  '/api/finance/counterparties',
  '/api/finance/journal/receipt-proxy',
  '/api/audit/access-logs',
  '/api/audit/access-log-reviews',
  '/api/logistics/parcel',
  '/api/scm/edi',
] as const;

export const DOWNLOAD_ROUTES = new Set([
  'POST /api/hr/recruiting/download-sar',
  'POST /api/settings/backups',
]);

export const DOWNLOAD_ROUTE_PATTERNS: RegExp[] = [
  /^GET \/api\/scm\/edi\/documents\/[A-Za-z0-9_-]+\/raw$/,
  /^GET \/api\/scm\/edi\/documents\/[A-Za-z0-9_-]+\/portal-export$/,
  /^GET \/api\/trade\/documents\/[A-Za-z0-9_-]+\/file\/([0-9]|1[0-9])$/,
];

export const VIEW_SCREEN_IDS = [
  'hr.staff',
  'hr.dashboard',
  'hr.paystub',
  'hr.recruiting',
  'settings.marketing-consent',
  'ai.hr-context',
] as const;

export const DOWNLOAD_SCREEN_IDS = [
  'dl.staff',
  'dl.paystub',
  'dl.payroll-ledger',
  'dl.withholding',
  'dl.ai-payroll',
  'dl.ai-attendance',
  'dl.ai-leave',
  'dl.marketing-consent',
  'dl.invite-codes',
  'dl.invite-errors',
  'dl.worm-csv',
  'dl.audit-csv',
  'dl.recruiting-logs',
  'dl.insurance',
] as const;

export const SCREEN_IDS = [
  ...VIEW_SCREEN_IDS,
  ...DOWNLOAD_SCREEN_IDS,
] as const;

export type ViewScreenId = typeof VIEW_SCREEN_IDS[number];
export type DownloadScreenId = typeof DOWNLOAD_SCREEN_IDS[number];
export type ScreenId = typeof SCREEN_IDS[number];

export const ACCESS_LOG_RETENTION_DAYS = 730;

function normalizePath(pathname: string): string {
  if (!pathname) return '';
  return pathname.length > 1 && pathname.endsWith('/') ? pathname.replace(/\/+$/, '') : pathname;
}

export function requestPathname(request: Request | NextRequest): string {
  if ('nextUrl' in request && request.nextUrl?.pathname) {
    return request.nextUrl.pathname;
  }
  if (request.url) {
    try {
      return new URL(request.url, 'http://localhost').pathname;
    } catch {
      return '';
    }
  }
  return '';
}

export function isAccessLoggedPath(pathname: string): boolean {
  const norm = normalizePath(pathname);
  for (const prefix of LOGGED_PATH_PREFIXES) {
    if (norm === prefix || norm.startsWith(`${prefix}/`)) {
      return true;
    }
  }
  return false;
}

export function isServerDownload(method: string, pathname: string): boolean {
  const norm = normalizePath(pathname);
  const routeKey = `${(method || 'GET').toUpperCase()} ${norm}`;
  return DOWNLOAD_ROUTES.has(routeKey) || DOWNLOAD_ROUTE_PATTERNS.some((pattern) => pattern.test(routeKey));
}

export function isValidScreenForKind(kind: 'VIEW' | 'DOWNLOAD', screen: string): boolean {
  if (kind === 'VIEW') {
    return (VIEW_SCREEN_IDS as readonly string[]).includes(screen);
  }
  if (kind === 'DOWNLOAD') {
    return (DOWNLOAD_SCREEN_IDS as readonly string[]).includes(screen);
  }
  return false;
}
