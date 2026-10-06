import crypto from 'crypto';
import { stripUndefined } from '@/lib/audit/wormLogger';
import { isServerDownload } from './accessLogScope';

export interface AccessLogEvent {
  t: number;
  k: 'API' | 'VIEW' | 'DOWNLOAD' | 'LOGIN';
  m?: string;
  p: string;
  q?: string;
  s?: string[];
  n?: number;
  ip: string;
  r?: string;
  i: string;
}

export const ALLOWED_SUBJECT_KEYS = new Set([
  'uid',
  'uids',
  'targetUid',
  'targetUids',
  'workerUid',
  'employee_uid',
  'employeeUid',
  'userId',
  'user_id',
  'staffId',
  'applicantId',
  'candidateId',
  'customerId',
  'leadId',
  'clientId',
  'docId',
  'id',
  'ids',
]);

const SUBJECT_VALUE_REGEX = /^[A-Za-z0-9_-]{1,128}$/;

export function bucketId(kstDate: string, uid: string, hour?: string): string {
  if (hour) {
    return `${kstDate}_${uid}_h${hour}`;
  }
  return `${kstDate}_${uid}`;
}

export function isSensitiveQueryKey(key: string): boolean {
  const lower = key.toLowerCase();
  if (lower === 'keyword') return false;
  return /(token|secret|password|passwd|code|otp|pin)/i.test(lower) ||
    (/key/i.test(lower) && !lower.includes('keyword'));
}

export function sanitizeQuery(query: string | URLSearchParams | null | undefined): string {
  if (!query) return '';
  let params: URLSearchParams;
  if (query instanceof URLSearchParams) {
    params = query;
  } else if (typeof query === 'string') {
    const raw = query.startsWith('?') ? query.slice(1) : query;
    params = new URLSearchParams(raw);
  } else {
    return '';
  }

  const clean = new URLSearchParams();
  for (const [k, v] of params.entries()) {
    if (!isSensitiveQueryKey(k)) {
      clean.append(k, v);
    }
  }

  const result = clean.toString();
  return result.length > 200 ? result.slice(0, 200) : result;
}

function collectFromVal(val: unknown, collected: string[]) {
  if (typeof val === 'string' && SUBJECT_VALUE_REGEX.test(val)) {
    collected.push(val);
  } else if (Array.isArray(val)) {
    for (const item of val) {
      if (typeof item === 'string' && SUBJECT_VALUE_REGEX.test(item)) {
        collected.push(item);
      }
    }
  }
}

export function extractSubjects(
  body?: unknown,
  query?: string | URLSearchParams | Record<string, any> | null
): string[] {
  const collected: string[] = [];

  // 1. From query parameters
  if (query) {
    if (query instanceof URLSearchParams) {
      for (const [k, v] of query.entries()) {
        if (ALLOWED_SUBJECT_KEYS.has(k)) collectFromVal(v, collected);
      }
    } else if (typeof query === 'string') {
      const qParams = new URLSearchParams(query.startsWith('?') ? query.slice(1) : query);
      for (const [k, v] of qParams.entries()) {
        if (ALLOWED_SUBJECT_KEYS.has(k)) collectFromVal(v, collected);
      }
    } else if (typeof query === 'object') {
      for (const [k, v] of Object.entries(query)) {
        if (ALLOWED_SUBJECT_KEYS.has(k)) collectFromVal(v, collected);
      }
    }
  }

  // 2. From body (top-level and 1st-level nested object arrays)
  if (body && typeof body === 'object') {
    if (Array.isArray(body)) {
      for (const item of body) {
        if (item && typeof item === 'object' && !Array.isArray(item)) {
          for (const [k, v] of Object.entries(item)) {
            if (ALLOWED_SUBJECT_KEYS.has(k)) collectFromVal(v, collected);
          }
        }
      }
    } else {
      for (const [key, value] of Object.entries(body)) {
        if (ALLOWED_SUBJECT_KEYS.has(key)) {
          collectFromVal(value, collected);
        } else if (Array.isArray(value)) {
          for (const item of value) {
            if (item && typeof item === 'object' && !Array.isArray(item)) {
              for (const [k, v] of Object.entries(item)) {
                if (ALLOWED_SUBJECT_KEYS.has(k)) collectFromVal(v, collected);
              }
            }
          }
        }
      }
    }
  }

  return Array.from(new Set(collected)).slice(0, 50);
}

export interface BuildApiEventParams {
  method?: string;
  pathname: string;
  query?: string | null;
  subjects?: string[];
  ip: string;
  gateResult?: string | null;
  count?: number;
  kind?: 'API' | 'VIEW' | 'DOWNLOAD' | 'LOGIN';
  timestamp?: number;
  nonce?: string;
}

export function buildApiEvent(params: BuildApiEventParams): AccessLogEvent {
  const method = params.method?.toUpperCase();
  const kind = params.kind ?? (method && isServerDownload(method, params.pathname) ? 'DOWNLOAD' : 'API');
  const cleanQ = params.query ? sanitizeQuery(params.query) : undefined;
  const subs = params.subjects && params.subjects.length > 0 ? params.subjects.slice(0, 50) : undefined;

  const event: AccessLogEvent = {
    t: params.timestamp ?? Date.now(),
    k: kind,
    m: method,
    p: params.pathname,
    q: cleanQ && cleanQ.length > 0 ? cleanQ : undefined,
    s: subs,
    n: typeof params.count === 'number' ? params.count : undefined,
    ip: params.ip || 'unknown',
    r: params.gateResult ?? 'OK',
    i: params.nonce ?? crypto.randomBytes(4).toString('hex'),
  };

  return stripUndefined(event);
}
