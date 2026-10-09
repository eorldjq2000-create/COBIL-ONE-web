import crypto from 'crypto';
import { PORTAL_QUERY_LIMITS, PORTAL_SCOPE_KEYS, PortalScopeKey } from './portalConstants';
import { PortalError } from './portalEmail';

export interface PortalScopeContext {
  client_id?: string;
  clientId?: string;
  company_code?: string;
  client_name?: string;
  clientName?: string;
  uid?: string;
}

export function normalizeScopeKey(key: string): string {
  try {
    return decodeURIComponent(key).toLowerCase().replace(/[^a-z0-9]/g, '');
  } catch {
    return key.toLowerCase().replace(/[^a-z0-9]/g, '');
  }
}

export function validatePortalPathId(id: unknown): boolean {
  if (typeof id !== 'string' || id.length === 0 || id.length > PORTAL_QUERY_LIMITS.maxPathIdLength) return false;
  if (id.includes('/') || id.includes('..') || id.includes('%2F') || id.includes('%2f')) return false;
  return PORTAL_QUERY_LIMITS.pathIdRegex.test(id);
}

export function assertPortalPathId(id: unknown): asserts id is string {
  if (!validatePortalPathId(id)) throw new PortalError('Invalid path ID', 'PORTAL_FORBIDDEN', 403);
}

export function parsePortalQuery(
  urlOrQuery: string | URL,
  allowedKeys: readonly string[] = [],
  context?: PortalScopeContext
): Record<string, string> {
  let searchStr = '';
  let params: URLSearchParams;

  if (typeof urlOrQuery === 'string') {
    const qIndex = urlOrQuery.indexOf('?');
    searchStr = qIndex !== -1 ? urlOrQuery.slice(qIndex + 1) : urlOrQuery;
    params = new URLSearchParams(searchStr);
  } else {
    searchStr = urlOrQuery.search.startsWith('?') ? urlOrQuery.search.slice(1) : urlOrQuery.search;
    params = urlOrQuery.searchParams;
  }

  if (searchStr.length > PORTAL_QUERY_LIMITS.maxQueryLength) {
    throw new PortalError('Query string exceeds maximum length of 2048', 'QUERY_TOO_LONG', 400);
  }

  const result: Record<string, string> = {};
  const seenKeys = new Set<string>();

  for (const rawKey of params.keys()) {
    if (seenKeys.has(rawKey)) continue;
    seenKeys.add(rawKey);

    const values = params.getAll(rawKey);
    const normKey = normalizeScopeKey(rawKey) as PortalScopeKey;

    if ((PORTAL_SCOPE_KEYS as readonly string[]).includes(normKey)) {
      if (!context) throw new PortalError(`Scope key ${rawKey} requires context`, 'SCOPE_MISMATCH', 403);

      let expected: string | undefined;
      if (normKey === 'clientid') expected = context.client_id || context.clientId;
      else if (normKey === 'companycode' || normKey === 'cc') expected = context.company_code;
      else if (normKey === 'clientname') expected = context.client_name || context.clientName;
      else if (normKey === 'uid') expected = context.uid;

      for (const val of values) {
        if (!expected || val !== expected) {
          throw new PortalError(`Scope mismatch for key ${rawKey}`, 'SCOPE_MISMATCH', 403);
        }
      }
      continue;
    }

    if (!allowedKeys.includes(rawKey)) throw new PortalError(`Unknown parameter: ${rawKey}`, 'UNKNOWN_PARAM', 400);
    if (values.length > 1) throw new PortalError(`Duplicate parameter: ${rawKey}`, 'DUPLICATE_PARAM', 400);
    result[rawKey] = values[0];
  }

  return result;
}

export interface PortalCursorPayload {
  id: string;
  [key: string]: unknown;
}

export function encodeCursor(payload: PortalCursorPayload): string {
  assertPortalPathId(payload.id);
  const dataStr = JSON.stringify(payload);
  const checksum = crypto.createHash('sha256').update(dataStr).digest('hex').slice(0, 16);
  const encoded = Buffer.from(JSON.stringify({ c: checksum, d: payload })).toString('base64url');

  if (encoded.length > PORTAL_QUERY_LIMITS.maxCursorLength) {
    throw new PortalError('Cursor exceeds maximum length of 200 characters', 'INVALID_CURSOR', 400);
  }
  return encoded;
}

export function decodeCursor<T extends PortalCursorPayload = PortalCursorPayload>(cursor: unknown): T {
  if (
    typeof cursor !== 'string' ||
    cursor.length === 0 ||
    cursor.length > PORTAL_QUERY_LIMITS.maxCursorLength ||
    !/^[A-Za-z0-9_-]+$/.test(cursor)
  ) {
    throw new PortalError('Invalid cursor string format', 'INVALID_CURSOR', 400);
  }

  try {
    const rawJson = Buffer.from(cursor, 'base64url').toString('utf8');
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== 'object' || !parsed.c || !parsed.d || typeof parsed.d.id !== 'string') {
      throw new Error('Malformed cursor payload');
    }
    const expectedChecksum = crypto.createHash('sha256').update(JSON.stringify(parsed.d)).digest('hex').slice(0, 16);
    if (parsed.c !== expectedChecksum) throw new Error('Cursor tampering detected');
    assertPortalPathId(parsed.d.id);
    return parsed.d as T;
  } catch {
    throw new PortalError('Invalid cursor payload or tampering detected', 'INVALID_CURSOR', 400);
  }
}

export function validatePortalDateRange(from?: string, to?: string, referenceDate: Date = new Date()): void {
  const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
  const parseCalendarDate = (dateStr: string): Date => {
    if (!dateRegex.test(dateStr)) throw new PortalError(`Invalid date format: ${dateStr}`, 'INVALID_DATE_RANGE', 400);
    const [y, m, d] = dateStr.split('-').map(Number);
    const date = new Date(Date.UTC(y, m - 1, d));
    if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
      throw new PortalError(`Invalid calendar date: ${dateStr}`, 'INVALID_DATE_RANGE', 400);
    }
    return date;
  };

  const fromDate = from ? parseCalendarDate(from) : undefined;
  const toDate = to ? parseCalendarDate(to) : undefined;

  if (fromDate && toDate) {
    if (fromDate.getTime() > toDate.getTime()) {
      throw new PortalError('from date cannot be later than to date', 'INVALID_DATE_RANGE', 400);
    }
    const diffDays = (toDate.getTime() - fromDate.getTime()) / (1000 * 60 * 60 * 24);
    if (diffDays > 366) {
      throw new PortalError('Date range cannot exceed 366 days', 'INVALID_DATE_RANGE', 400);
    }
  }

  if (to) {
    const kstNow = new Date(referenceDate.getTime() + 9 * 60 * 60 * 1000);
    const todayKst = kstNow.toISOString().slice(0, 10);
    if (to > todayKst) throw new PortalError('to date cannot be in the future (KST)', 'INVALID_DATE_RANGE', 400);
  }
}
