import { NextRequest } from 'next/server';
import { getAuth } from 'firebase-admin/auth';
import { adminApp, getAdminDb } from './firebase-admin';
import { verifyFirebaseIdToken } from './verify-firebase-token';
import { evaluateAccess, AuthGateOptions } from './authGate';
import { isMfaSatisfied, isMfaPendingAllowedPath } from './mfaPolicy';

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

export interface VerifiedAuthSuccess {
  uid: string;
  userData: AppUserData;
  error?: undefined;
  status: 200;
}

export interface VerifiedAuthFailure {
  uid?: undefined;
  userData?: undefined;
  error: string;
  status: number;
}

export type VerifiedAuthResult = VerifiedAuthSuccess | VerifiedAuthFailure;

export interface VerifiedIdentitySuccess {
  uid: string;
  userData?: AppUserData;
  error?: undefined;
  status: 200;
}

export type VerifiedIdentityResult = VerifiedIdentitySuccess | VerifiedAuthFailure;

export async function resolveUidFromRequest(
  request: NextRequest
): Promise<{ uid?: string; decoded?: Record<string, any>; error?: string; status?: number }> {
  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!projectId) {
    return { error: 'Vercel 환경 변수에 FIREBASE_PROJECT_ID가 없습니다.', status: 401 };
  }

  let uid: string | undefined;
  let decoded: Record<string, any> | undefined;

  // 1) Bearer ID 토큰 우선 시도
  const authHeader = request.headers.get('Authorization');
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.split('Bearer ')[1];
    try {
      const decodedToken = await verifyFirebaseIdToken(token, projectId);
      uid = decodedToken.uid;
      decoded = decodedToken;
    } catch { /* Bearer 실패 시 세션쿠키로 폴백 */ }
  }

  // 2) 세션쿠키(session) 폴백
  if (!uid) {
    const sessionCookie = request.cookies.get('session')?.value;
    if (sessionCookie) {
      try {
        const decodedClaims = await getAuth(adminApp).verifySessionCookie(sessionCookie, true);
        uid = decodedClaims.uid;
        decoded = decodedClaims;
      } catch { /* 세션쿠키도 실패 */ }
    }
  }

  if (!uid) {
    return { error: 'Unauthorized: 유효한 인증 정보가 없습니다', status: 401 };
  }

  return { uid, decoded };
}

async function fetchUserDoc(uid: string) {
  try {
    const docSnap = await getAdminDb().collection('Users').doc(uid).get();
    return { doc: docSnap };
  } catch (firestoreError: unknown) {
    const err = firestoreError as { code?: number | string; message?: string };
    const code = err?.code;
    const normalizedCode = code !== undefined ? String(code).toUpperCase().replace(/-/g, '_') : '';
    const isTransient = ['8', '14', '4'].includes(normalizedCode) ||
      ['RESOURCE_EXHAUSTED', 'UNAVAILABLE', 'DEADLINE_EXCEEDED'].some((k) => normalizedCode.includes(k));

    if (isTransient) {
      console.error('Firestore transient error in fetchUserDoc:', firestoreError);
      return { transientError: true as const };
    }
    throw firestoreError;
  }
}

export async function verifyUser(
  request: NextRequest,
  opts?: AuthGateOptions
): Promise<VerifiedAuthResult> {
  try {
    const authResolution = await resolveUidFromRequest(request);
    if (!authResolution.uid) {
      return {
        error: authResolution.error || 'Unauthorized: 유효한 인증 정보가 없습니다',
        status: authResolution.status || 401,
      };
    }
    const uid = authResolution.uid;
    const decoded = authResolution.decoded;

    const userDocResult = await fetchUserDoc(uid);
    if ('transientError' in userDocResult) {
      return { error: '일시적 장애입니다. 잠시 후 다시 시도해 주세요.', status: 503 };
    }

    const userDoc = userDocResult.doc;
    if (!userDoc.exists) {
      return { error: 'User not found', status: 404 };
    }

    const userData = (userDoc.data() || {}) as AppUserData;

    const pathname = request.nextUrl?.pathname || (request.url ? new URL(request.url).pathname : '');
    if (!isMfaSatisfied(decoded, userData) && !isMfaPendingAllowedPath(pathname)) {
      return { error: 'MFA_REQUIRED', status: 401 };
    }

    const gateResult = evaluateAccess(userData, opts);
    if (!gateResult.ok) {
      return { error: gateResult.code, status: gateResult.status };
    }

    const successResult: VerifiedAuthSuccess = { uid, userData, status: 200 };
    return successResult;
  } catch (error: unknown) {
    console.error('User verification error:', error);
    return { error: 'Firebase 인증 에러: 알 수 없는 서버 에러', status: 401 };
  }
}

export async function verifyIdentity(
  request: NextRequest
): Promise<VerifiedIdentityResult> {
  try {
    const authResolution = await resolveUidFromRequest(request);
    if (!authResolution.uid) {
      return {
        error: authResolution.error || 'Unauthorized: 유효한 인증 정보가 없습니다',
        status: authResolution.status || 401,
      };
    }
    const uid = authResolution.uid;
    const decoded = authResolution.decoded;

    const userDocResult = await fetchUserDoc(uid);
    if ('transientError' in userDocResult) {
      return { error: '일시적 장애입니다. 잠시 후 다시 시도해 주세요.', status: 503 };
    }

    const userDoc = userDocResult.doc;
    if (!userDoc.exists) {
      return { uid, status: 200 };
    }

    const userData = (userDoc.data() || {}) as AppUserData;

    const pathname = request.nextUrl?.pathname || (request.url ? new URL(request.url).pathname : '');
    if (!isMfaSatisfied(decoded, userData) && !isMfaPendingAllowedPath(pathname)) {
      return { error: 'MFA_REQUIRED', status: 401 };
    }

    const gateResult = evaluateAccess(userData, { allowPending: true });
    if (!gateResult.ok) {
      return { error: gateResult.code, status: gateResult.status };
    }

    return { uid, userData, status: 200 };
  } catch (error: unknown) {
    console.error('Identity verification error:', error);
    return { error: 'Firebase 인증 에러: 알 수 없는 서버 에러', status: 401 };
  }
}
