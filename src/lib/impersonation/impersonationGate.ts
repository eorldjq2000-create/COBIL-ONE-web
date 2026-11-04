import { NextRequest } from 'next/server';
import { requestPathname } from '@/lib/audit/accessLogScope';
import {
  IMPERSONATION_SESSIONS_COLLECTION,
  SUPPORT_ACCESS_SESSIONS_COLLECTION,
  isImpersonationBlockedRoute,
  isReadOnlyMethod,
} from './impersonationPolicy';
import { ImpersonationGateResult } from './impersonationTypes';

function parseTimestampMillis(val: unknown): number {
  if (!val) return 0;
  if (typeof (val as { toMillis?: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().getTime();
  }
  if (val instanceof Date) return val.getTime();
  const parsed = new Date(val as string | number).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

export async function enforceImpersonationGate(
  request: NextRequest | Request,
  decoded: Record<string, any>,
  adminDb: FirebaseFirestore.Firestore
): Promise<ImpersonationGateResult> {
  const method = request.method;
  if (!isReadOnlyMethod(method)) {
    return { ok: false, error: 'IMPERSONATION_READ_ONLY', code: 'IMPERSONATION_READ_ONLY', status: 403 };
  }

  const pathname = requestPathname(request);
  if (isImpersonationBlockedRoute(pathname)) {
    return { ok: false, error: 'IMPERSONATION_ROUTE_BLOCKED', code: 'IMPERSONATION_ROUTE_BLOCKED', status: 403 };
  }

  const sid = String(
    decoded.sid ||
    (request.headers?.get ? request.headers.get('x-impersonation-session') : '') ||
    ''
  ).trim();

  if (!sid) {
    return { ok: false, error: 'IMPERSONATION_SESSION_INVALID', code: 'IMPERSONATION_SESSION_INVALID', status: 401 };
  }

  let sessionDoc = await adminDb.collection(IMPERSONATION_SESSIONS_COLLECTION).doc(sid).get();
  let collectionName = IMPERSONATION_SESSIONS_COLLECTION;
  if (!sessionDoc.exists) {
    sessionDoc = await adminDb.collection(SUPPORT_ACCESS_SESSIONS_COLLECTION).doc(sid).get();
    collectionName = SUPPORT_ACCESS_SESSIONS_COLLECTION;
  }

  if (!sessionDoc.exists) {
    return { ok: false, error: 'IMPERSONATION_SESSION_EXPIRED', code: 'IMPERSONATION_SESSION_EXPIRED', status: 401 };
  }

  const sessionData = sessionDoc.data() || {};
  if (sessionData.status !== 'ACTIVE') {
    return { ok: false, error: 'IMPERSONATION_SESSION_EXPIRED', code: 'IMPERSONATION_SESSION_EXPIRED', status: 401 };
  }

  const expiresMillis = parseTimestampMillis(sessionData.expires_at);
  if (expiresMillis > 0 && expiresMillis <= Date.now()) {
    return { ok: false, error: 'IMPERSONATION_SESSION_EXPIRED', code: 'IMPERSONATION_SESSION_EXPIRED', status: 401 };
  }

  try {
    const adminUid = String(decoded.admin || sessionData.admin_uid || '');
    await adminDb.collection(collectionName).doc(sid).collection('events').add({
      path: pathname,
      method,
      admin_uid: adminUid,
      timestamp: new Date(),
    });
  } catch (auditErr) {
    console.error('Failed to append impersonation audit event:', auditErr);
  }

  return { ok: true };
}
