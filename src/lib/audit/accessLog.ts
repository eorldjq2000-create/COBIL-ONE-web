import { NextRequest, after } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { getClientIp } from '@/lib/http/clientIp';
import { toKstDateString, toKstDateTimeString } from '@/lib/kst';
import { stripUndefined } from '@/lib/audit/wormLogger';
import { AppUserData } from '@/lib/api-auth';
import { isAccessLoggedPath } from './accessLogScope';
import { AccessLogEvent, bucketId, buildApiEvent, extractSubjects } from './accessLogEntry';

export function isSizeOverflowError(err: unknown): boolean {
  const msg = String((err as any)?.message || '');
  const code = String((err as any)?.code || '');
  return /exceed.*(size|limit|bytes)|maximum allowed size|1048576|too large|document.*size/i.test(msg) ||
    (code.toUpperCase().includes('RESOURCE_EXHAUSTED') && /size|large|bytes/i.test(msg));
}

export interface WriteEventOptions {
  throwOnError?: boolean;
}

export async function writeEvent(
  company_code: string,
  uid: string,
  userData: AppUserData | undefined,
  event: AccessLogEvent,
  requestOrUa?: Request | NextRequest | string,
  options?: WriteEventOptions
): Promise<void> {
  const kstDate = toKstDateString(new Date(event.t));
  const bId = bucketId(kstDate, uid);

  let ua: string | undefined;
  if (typeof requestOrUa === 'string') {
    ua = requestOrUa.slice(0, 120);
  } else if (requestOrUa && 'headers' in requestOrUa) {
    const rawUa = requestOrUa.headers?.get ? requestOrUa.headers.get('user-agent') : null;
    if (rawUa) ua = rawUa.slice(0, 120);
  }

  const docData = stripUndefined({
    uid,
    name: userData?.name || userData?.user_name || undefined,
    rank: userData?.rank || undefined,
    role: userData?.role || undefined,
    ua,
    count: FieldValue.increment(1),
    last_at: FieldValue.serverTimestamp(),
    events: FieldValue.arrayUnion(event),
  });

  const db = getAdminDb();
  const docRef = db.collection('Companies').doc(company_code).collection('AccessLogs').doc(bId);

  try {
    await docRef.set(docData, { merge: true });
  } catch (err: unknown) {
    if (isSizeOverflowError(err)) {
      const kstHour = toKstDateTimeString(new Date(event.t)).slice(11, 13);
      const overflowRef = db.collection('Companies').doc(company_code).collection('AccessLogs').doc(bucketId(kstDate, uid, kstHour));
      try {
        await overflowRef.set({ ...docData, overflow: true }, { merge: true });
        return;
      } catch (overflowErr) {
        console.error('writeEvent overflow fallback error:', overflowErr);
        if (options?.throwOnError) throw overflowErr;
      }
    } else {
      console.error('writeEvent error:', err);
      if (options?.throwOnError) throw err;
    }
  }
}

export async function recordApiAccess(
  request: Request | NextRequest,
  pathname: string,
  uid: string,
  userData?: AppUserData,
  gateError?: string
): Promise<void> {
  try {
    if (!uid || !userData?.company_code || !isAccessLoggedPath(pathname)) return;

    const method = (request.method || 'GET').toUpperCase();
    let queryStr = '';
    if ('nextUrl' in request && request.nextUrl?.search) {
      queryStr = request.nextUrl.search;
    } else if (request.url) {
      try { queryStr = new URL(request.url, 'http://localhost').search; } catch { /* ignore */ }
    }

    let body: unknown;
    const isWrite = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);
    const contentType = request.headers?.get ? request.headers.get('content-type') || '' : '';
    if (isWrite && contentType.toLowerCase().includes('application/json') && !request.bodyUsed) {
      const lenHeader = request.headers?.get ? request.headers.get('content-length') : null;
      const contentLength = lenHeader ? parseInt(lenHeader, 10) : 0;
      if (isNaN(contentLength) || contentLength <= 65536) {
        try {
          const cloned = request.clone();
          const text = await cloned.text();
          if (text.length <= 65536) body = JSON.parse(text);
        } catch { /* ignore body parse error */ }
      }
    }

    const subjects = extractSubjects(body, queryStr);
    const ip = getClientIp(request);
    const event = buildApiEvent({
      method, pathname, query: queryStr, subjects, ip, gateResult: gateError ?? 'OK',
    });

    const runWrite = async () => {
      try {
        await writeEvent(userData.company_code, uid, userData, event, request);
      } catch (writeErr) {
        console.error('recordApiAccess runWrite error:', writeErr);
      }
    };

    try { after(runWrite); } catch { await runWrite(); }
  } catch (err) {
    console.error('recordApiAccess error:', err);
  }
}

export async function recordClientEvent(params: {
  company_code: string;
  uid: string;
  userData?: AppUserData;
  kind: 'VIEW' | 'DOWNLOAD';
  screen: string;
  ids?: string[];
  count?: number;
  q?: string;
  ip: string;
  userAgent?: string;
}): Promise<void> {
  const event = buildApiEvent({
    method: params.kind === 'DOWNLOAD' ? 'DOWNLOAD' : 'GET',
    pathname: params.screen,
    query: params.q,
    subjects: params.ids,
    ip: params.ip,
    count: params.count,
    kind: params.kind,
    gateResult: 'OK',
  });
  if (params.kind === 'DOWNLOAD') require('@/lib/billing/usageStamp').queueDownloadStamp(params.company_code, params.uid, params.screen);
  await writeEvent(params.company_code, params.uid, params.userData, event, params.userAgent, { throwOnError: true });
}

export async function recordLoginIfFresh(token: string, request: Request | NextRequest): Promise<void> {
  try {
    if (!token || typeof token !== 'string') return;
    const parts = token.split('.');
    if (parts.length < 2) return;
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    const authTime = typeof payload.auth_time === 'number' ? payload.auth_time : null;
    if (!authTime) return;

    const diff = Math.floor(Date.now() / 1000) - authTime;
    if (diff < 0 || diff > 120) return;

    const uid = payload.user_id || payload.sub || payload.uid;
    if (!uid || typeof uid !== 'string') return;

    const userSnap = await getAdminDb().collection('Users').doc(uid).get();
    if (!userSnap.exists) return;
    const userData = userSnap.data() as AppUserData | undefined;
    if (!userData?.company_code) return;

    const event = buildApiEvent({
      method: 'POST', pathname: '/api/auth/session', subjects: [uid], ip: getClientIp(request), kind: 'LOGIN', gateResult: 'OK',
    });
    await writeEvent(userData.company_code, uid, userData, event, request);
  } catch (err) {
    console.error('recordLoginIfFresh error:', err);
  }
}
