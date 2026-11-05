import { NextRequest } from 'next/server';
import { getAuth } from 'firebase-admin/auth';
import { adminApp, getAdminDb } from './firebase-admin';
import { verifyFirebaseIdToken } from './verify-firebase-token';
import { evaluateAccess, AuthGateOptions } from './authGate';
import { accessGate } from './mfaPolicy';
import { piiMfaGate } from './mfaPiiGate';
import { checkApiModuleAccess } from '@/lib/billing/userModuleGate';
import { requestPathname } from '@/lib/audit/accessLogScope';
import { recordApiAccess } from '@/lib/audit/accessLog';
import { isPortalClaim } from './portal/portalClaim';
import { enforceImpersonationGate } from './impersonation/impersonationGate';

export { type AuthGateOptions } from './authGate';

export interface AppUserData {
  uid: string;
  company_code: string;
  role?: string;
  rank?: string;
  name?: string;
  user_name?: string;
  email?: string;
  branch?: string;
  branch_code?: string;
  position_name?: string;
  permission_level?: number;
  [key: string]: unknown;
}

export interface VerifiedAuthSuccess { uid: string; userData: AppUserData; decoded?: Record<string, any>; isImpersonated?: boolean; isImpersonation?: boolean; error?: undefined; code?: undefined; status: 200; }
export interface VerifiedAuthFailure { uid?: undefined; userData?: undefined; error: string; code?: string; status: number; }
export type VerifiedAuthResult = VerifiedAuthSuccess | VerifiedAuthFailure;
export interface VerifiedIdentitySuccess { uid: string; userData?: AppUserData; error?: undefined; code?: undefined; status: 200; }
export type VerifiedIdentityResult = VerifiedIdentitySuccess | VerifiedAuthFailure;
export interface VerifiedTokenMfaSuccess { uid: string; decoded: Record<string, any>; userData?: AppUserData; error?: undefined; code?: undefined; status: 200; }
export type VerifiedTokenMfaResult = VerifiedTokenMfaSuccess | VerifiedAuthFailure;

export async function resolveUidFromRequest(
  request: NextRequest | Request,
  explicitToken?: string
): Promise<{ uid?: string; decoded?: Record<string, any>; error?: string; status?: number }> {
  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!projectId) return { error: 'Vercel 환경 변수에 FIREBASE_PROJECT_ID가 없습니다.', status: 401 };

  let uid: string | undefined;
  let decoded: Record<string, any> | undefined;

  const authHeader = request.headers?.get ? request.headers.get('Authorization') : null;
  if (authHeader?.startsWith('Bearer ')) {
    try {
      const decodedToken = await verifyFirebaseIdToken(authHeader.split('Bearer ')[1], projectId);
      uid = decodedToken.uid;
      decoded = decodedToken;
    } catch { /* fallback */ }
  }

  if (!uid) {
    let sessionCookie: string | undefined;
    if ('cookies' in request && typeof (request as any).cookies?.get === 'function') {
      sessionCookie = (request as any).cookies.get('session')?.value;
    } else if (request.headers?.get) {
      const match = request.headers.get('cookie')?.match(/(?:^|;\s*)session=([^;]+)/);
      if (match) sessionCookie = match[1];
    }
    if (sessionCookie) {
      try {
        const decodedClaims = await getAuth(adminApp).verifySessionCookie(sessionCookie, true);
        uid = decodedClaims.uid;
        decoded = decodedClaims;
      } catch { /* fallback */ }
    }
  }

  if (!uid && explicitToken) {
    try {
      const decodedToken = await verifyFirebaseIdToken(explicitToken, projectId);
      uid = decodedToken.uid;
      decoded = decodedToken;
    } catch { /* fallback */ }
  }

  if (!uid) return { error: 'Unauthorized: 유효한 인증 정보가 없습니다', status: 401 };
  return { uid, decoded };
}

async function fetchUserDoc(uid: string) {
  try {
    const docSnap = await getAdminDb().collection('Users').doc(uid).get();
    return { doc: docSnap };
  } catch (firestoreError: unknown) {
    const code = String((firestoreError as { code?: unknown })?.code || '').toUpperCase().replace(/-/g, '_');
    const isTransient = ['8', '14', '4'].includes(code) ||
      ['RESOURCE_EXHAUSTED', 'UNAVAILABLE', 'DEADLINE_EXCEEDED'].some((k) => code.includes(k));
    if (isTransient) {
      console.error('Firestore transient error in fetchUserDoc:', firestoreError);
      return { transientError: true as const };
    }
    throw firestoreError;
  }
}

export async function verifyTokenWithMfa(
  request: NextRequest | Request,
  token?: string
): Promise<VerifiedTokenMfaResult> {
  try {
    const authResolution = await resolveUidFromRequest(request, token);
    if (!authResolution.uid) {
      return { error: authResolution.error || 'Unauthorized: 유효한 인증 정보가 없습니다', status: authResolution.status || 401 };
    }
    const decoded = authResolution.decoded || {};
    const uid = (decoded.imp && decoded.target_uid) ? String(decoded.target_uid) : authResolution.uid;

    if (isPortalClaim(decoded)) return { error: 'PORTAL_ACCOUNT', code: 'PORTAL_ACCOUNT', status: 403 };

    const userDocResult = await fetchUserDoc(uid);
    if ('transientError' in userDocResult) {
      return { error: '일시적 장애입니다. 잠시 후 다시 시도해 주세요.', status: 503 };
    }

    const userDoc = userDocResult.doc;
    const userData = userDoc.exists ? ((userDoc.data() || {}) as AppUserData) : undefined;
    const pathname = requestPathname(request);
    const isImp = decoded.imp === true;
    if (isImp) {
      const impCheck = await enforceImpersonationGate(request, decoded, getAdminDb());
      if (!impCheck.ok) {
        await recordApiAccess(request, pathname, uid, userData, impCheck.error);
        return { error: impCheck.error, code: impCheck.code, status: impCheck.status };
      }
    }
    const gate = isImp ? null : accessGate(decoded, userData, pathname);
    const pii = (gate || isImp) ? null : await piiMfaGate(uid, userData, pathname, getAdminDb());
    await recordApiAccess(request, pathname, uid, userData, (gate ?? pii)?.error);
    if (gate) return { error: gate.error, status: gate.status };
    if (pii) return { error: pii.error, status: pii.status };

    return { uid, decoded, userData, status: 200 };
  } catch (error: unknown) {
    console.error('verifyTokenWithMfa error:', error);
    return { error: 'Firebase 인증 에러: 알 수 없는 서버 에러', status: 401 };
  }
}

function isUserSuspended(u: AppUserData): boolean {
  return u.status === 'SUSPENDED' || u.status === 'DISABLED' || u.is_suspended === true || u.disabled === true || u.is_disabled === true;
}

export async function verifyUser(request: NextRequest, opts?: AuthGateOptions): Promise<VerifiedAuthResult> {
  try {
    const tokenResult = await verifyTokenWithMfa(request);
    if (tokenResult.status !== 200 || !tokenResult.uid) {
      return { error: tokenResult.error || 'Unauthorized', code: tokenResult.code, status: tokenResult.status };
    }
    if (!tokenResult.userData) return { error: 'User not found', status: 404 };
    if (isUserSuspended(tokenResult.userData)) {
      return { error: 'ACCOUNT_SUSPENDED', code: 'ACCOUNT_SUSPENDED', status: 403 };
    }
    const gateResult = evaluateAccess(tokenResult.userData, opts);
    if (!gateResult.ok) return { error: gateResult.code, status: gateResult.status };

    const path = requestPathname(request);
    const gateCheck = await checkApiModuleAccess({
      company_code: tokenResult.userData.company_code, path, userData: tokenResult.userData, method: request.method, uid: tokenResult.uid,
    });
    if (!gateCheck.ok) return { error: gateCheck.error || 'MODULE_NOT_SUBSCRIBED', status: gateCheck.status || 403 };
    const isImpersonation = Boolean(tokenResult.decoded?.imp);
    return {
      uid: tokenResult.uid,
      userData: tokenResult.userData,
      status: 200,
      ...(isImpersonation ? { isImpersonation: true, isImpersonated: true, decoded: tokenResult.decoded } : {}),
    };
  } catch (error: unknown) {
    console.error('User verification error:', error);
    return { error: 'Firebase 인증 에러: 알 수 없는 서버 에러', status: 401 };
  }
}

export async function verifyIdentity(request: NextRequest): Promise<VerifiedIdentityResult> {
  try {
    const tokenResult = await verifyTokenWithMfa(request);
    if (tokenResult.status !== 200 || !tokenResult.uid) {
      return { error: tokenResult.error || 'Unauthorized', code: tokenResult.code, status: tokenResult.status };
    }
    if (!tokenResult.userData) return { uid: tokenResult.uid, status: 200 };
    if (isUserSuspended(tokenResult.userData)) {
      return { error: 'ACCOUNT_SUSPENDED', code: 'ACCOUNT_SUSPENDED', status: 403 };
    }
    const gateResult = evaluateAccess(tokenResult.userData, { allowPending: true });
    if (!gateResult.ok) return { error: gateResult.code, status: gateResult.status };
    return { uid: tokenResult.uid, userData: tokenResult.userData, status: 200 };
  } catch (error: unknown) {
    console.error('Identity verification error:', error);
    return { error: 'Firebase 인증 에러: 알 수 없는 서버 에러', status: 401 };
  }
}
