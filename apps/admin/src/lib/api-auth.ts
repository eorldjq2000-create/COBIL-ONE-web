import { NextRequest } from 'next/server';
import { adminDb } from './firebase-admin';
import { verifyFirebaseIdToken } from './verify-firebase-token';
import { isAdminMfaConfigured } from './auth/adminMfa';
import {
  evaluateAdminMfa,
  AdminMfaOutcome,
  AdminMfaGraceInfo,
} from './auth/adminMfaPolicy';

export interface AdminAuthSuccess {
  uid: string;
  userData: FirebaseFirestore.DocumentData;
  status: 200;
  error?: undefined;
  mfa?: {
    outcome: AdminMfaOutcome;
    grace?: AdminMfaGraceInfo;
  };
}

export interface AdminAuthFailure {
  error: string;
  status: number;
  uid?: undefined;
  userData?: undefined;
  mfa?: undefined;
}

export type AdminAuthResult = AdminAuthSuccess | AdminAuthFailure;

export async function verifyAdmin(
  request: NextRequest,
  opts?: { mfaPending?: boolean }
): Promise<AdminAuthResult> {
  try {
    const authHeader = request.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return { error: 'Unauthorized', status: 401 };
    }

    const token = authHeader.split('Bearer ')[1];
    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || '';
    const decodedToken = await verifyFirebaseIdToken(token, projectId);
    const uid = decodedToken.uid;

    const userDoc = await adminDb.collection('Users').doc(uid).get();
    if (!userDoc.exists) {
      return { error: 'User not found', status: 404 };
    }

    const userData = userDoc.data();
    if (userData?.is_blocked === true) {
      return { error: 'ACCOUNT_BLOCKED', status: 403 };
    }
    if (userData?.is_withdrawn === true || userData?.status === 'WITHDRAWN') {
      return { error: 'ACCOUNT_WITHDRAWN', status: 403 };
    }
    if (userData?.role !== 'admin') {
      return { error: 'Forbidden: Admin access required', status: 403 };
    }

    // Admins 문서 존재 확인 (SPEC §4-2: 부재 시 AUTH_FORBIDDEN_ADMIN_DOC_MISSING 403)
    const adminDoc = await adminDb.collection('Admins').doc(uid).get();
    if (!adminDoc.exists) {
      return { error: 'AUTH_FORBIDDEN_ADMIN_DOC_MISSING', status: 403 };
    }

    const adminData = adminDoc.data();
    const configured = isAdminMfaConfigured();
    const mfaResult = evaluateAdminMfa(adminData, decodedToken, Date.now(), configured);

    if (mfaResult.patch) {
      await adminDb.collection('Admins').doc(uid).update(mfaResult.patch);
    }

    const isPending = opts?.mfaPending === true;

    if (!isPending) {
      if (mfaResult.outcome === 'challenge') {
        return { error: 'AUTH_MFA_REQUIRED', status: 401 };
      }
      if (mfaResult.outcome === 'enroll') {
        return { error: 'AUTH_MFA_ENROLL_REQUIRED', status: 401 };
      }
      if (mfaResult.outcome === 'not_configured') {
        return { error: 'ADMIN_MFA_NOT_CONFIGURED', status: 503 };
      }
    }

    return {
      uid,
      userData: userData || {},
      status: 200,
      mfa: {
        outcome: mfaResult.outcome,
        grace: mfaResult.grace,
      },
    };
  } catch (error) {
    console.error('Admin verification error:', error);
    return { error: 'Invalid token or server error', status: 401 };
  }
}
