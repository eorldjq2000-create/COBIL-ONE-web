import { NextRequest } from 'next/server';
import { getAuth } from 'firebase-admin/auth';
import { adminApp, getAdminDb } from './firebase-admin';
import { verifyFirebaseIdToken } from './verify-firebase-token';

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

export async function verifyUser(request: NextRequest): Promise<VerifiedAuthResult> {
  try {
    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    if (!projectId) {
      return { error: 'Vercel 환경 변수에 FIREBASE_PROJECT_ID가 없습니다.', status: 401 };
    }

    let uid: string | undefined;

    // 1) Bearer ID 토큰 우선 시도
    const authHeader = request.headers.get('Authorization');
    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.split('Bearer ')[1];
      try {
        const decodedToken = await verifyFirebaseIdToken(token, projectId);
        uid = decodedToken.uid;
      } catch { /* Bearer 실패 시 세션쿠키로 폴백 */ }
    }

    // 2) 세션쿠키(session) 폴백
    if (!uid) {
      const sessionCookie = request.cookies.get('session')?.value;
      if (sessionCookie) {
        try {
          const decodedClaims = await getAuth(adminApp).verifySessionCookie(sessionCookie, true);
          uid = decodedClaims.uid;
        } catch { /* 세션쿠키도 실패 */ }
      }
    }

    if (!uid) {
      return { error: 'Unauthorized: 유효한 인증 정보가 없습니다', status: 401 };
    }

    // company_code/role/rank 등은 항상 Firestore에서 조회 — claims를 신뢰하지 않음
    let userDoc;
    try {
      userDoc = await getAdminDb().collection('Users').doc(uid).get();
    } catch (firestoreError: unknown) {
      const err = firestoreError as { code?: number | string; message?: string };
      const code = err?.code;
      const isTransient =
        code === 8 ||
        code === 14 ||
        code === 4 ||
        code === '8' ||
        code === '14' ||
        code === '4' ||
        code === 'RESOURCE_EXHAUSTED' ||
        code === 'UNAVAILABLE' ||
        code === 'DEADLINE_EXCEEDED' ||
        (typeof code === 'string' &&
          (code.toUpperCase().includes('RESOURCE_EXHAUSTED') ||
            code.toUpperCase().includes('UNAVAILABLE') ||
            code.toUpperCase().includes('DEADLINE_EXCEEDED')));

      if (isTransient) {
        console.error('Firestore transient error in verifyUser:', firestoreError);
        return { error: '일시적 장애입니다. 잠시 후 다시 시도해 주세요.', status: 503 };
      }
      throw firestoreError;
    }

    if (!userDoc.exists) {
      return { error: 'User not found', status: 404 };
    }

    const userData = (userDoc.data() || {}) as AppUserData;
    return { uid, userData, status: 200 };
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : '알 수 없는 서버 에러';
    console.error('User verification error:', error);
    return { error: `Firebase 인증 에러: ${errorMessage}`, status: 401 };
  }
}
