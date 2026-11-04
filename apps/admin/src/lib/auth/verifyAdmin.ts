import { getAuth } from 'firebase-admin/auth';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminApp, adminDb } from '@/lib/firebase-admin';
import { NextResponse } from 'next/server';
import { isAdminMfaConfigured } from './adminMfa';
import {
  evaluateAdminMfa,
  AdminMfaOutcome,
  AdminMfaGraceInfo,
} from './adminMfaPolicy';

export interface AdminSession {
  uid: string;
  email: string;
  role: string;
  sessionToken: string;
  superAdmin?: boolean;
  authTime?: number;
  mfa?: {
    outcome: AdminMfaOutcome;
    grace?: AdminMfaGraceInfo;
  };
}

/**
 * 타이밍 공격 방지를 위한 상수시간 문자열 비교
 */
export function constantTimeCompare(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

/**
 * COBIL-admin Secure verifyAdmin Helper
 * Fail-Closed Authorization & Session Token Verification
 * 2차인증(MFA) 강제 판정 포함 (유예 3일 또는 로그인 3회)
 */
export async function verifyAdmin(
  req: Request,
  opts?: { mfaPending?: boolean }
): Promise<AdminSession> {
  const authHeader = req.headers.get('authorization');
  if (!authHeader || (!authHeader.startsWith('Bearer ') && authHeader !== 'Bearer')) {
    throw new Error('AUTH_MISSING: Authorization Bearer token is required.');
  }

  const sessionToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!sessionToken) {
    throw new Error('AUTH_INVALID: Bearer token cannot be empty.');
  }

  // Firebase Admin ID Token & Role Verification
  try {
    const adminApp = getAdminApp();
    const decodedToken = await getAuth(adminApp).verifyIdToken(sessionToken);

    // Admins 컬렉션에 uid 문서 존재 여부로 관리자 권한 판정 (firestore.rules:144 동일 기준)
    const adminDoc = await adminDb.collection('Admins').doc(decodedToken.uid).get();
    if (!adminDoc.exists) {
      throw new Error('AUTH_FORBIDDEN: User does not possess admin privileges.');
    }

    // Users 문서는 이메일/역할 표시용으로만 보조 조회 (부재 시에도 관리자 잠금 차단)
    const userDoc = await adminDb.collection('Users').doc(decodedToken.uid).get();
    const userData = userDoc.exists ? userDoc.data() : null;

    if (userData) {
      if (userData.is_blocked === true) {
        const err: any = new Error('AUTH_FORBIDDEN: ACCOUNT_BLOCKED');
        err.status = 403;
        throw err;
      }
      if (userData.is_withdrawn === true || userData.status === 'WITHDRAWN') {
        const err: any = new Error('AUTH_FORBIDDEN: ACCOUNT_WITHDRAWN');
        err.status = 403;
        throw err;
      }
    }

    // MFA 강제 판정 (사장님 결정 D20: 3일 또는 로그인 3회 유예)
    const adminData = adminDoc.data();
    const configured = isAdminMfaConfigured();
    const mfaResult = evaluateAdminMfa(adminData, decodedToken, Date.now(), configured);

    if (mfaResult.patch) {
      await adminDb.collection('Admins').doc(decodedToken.uid).update(mfaResult.patch);
    }

    const isPending = opts?.mfaPending === true;

    if (!isPending) {
      if (mfaResult.outcome === 'challenge') {
        throw new Error('AUTH_MFA_REQUIRED');
      }
      if (mfaResult.outcome === 'enroll') {
        throw new Error('AUTH_MFA_ENROLL_REQUIRED');
      }
      if (mfaResult.outcome === 'not_configured') {
        const err: any = new Error('AUTH_ADMIN_MFA_NOT_CONFIGURED');
        err.status = 503;
        throw err;
      }
    }

    const session: AdminSession = {
      uid: decodedToken.uid,
      email: decodedToken.email || userData?.email || '',
      role: userData?.role ?? 'admin',
      sessionToken,
      superAdmin: adminDoc.data()?.superAdmin === true,
      authTime: typeof decodedToken.auth_time === 'number' ? decodedToken.auth_time : undefined,
      mfa: {
        outcome: mfaResult.outcome,
        grace: mfaResult.grace,
      },
    };

    return session;
  } catch (err: any) {
    if (err.message?.startsWith('AUTH_') || err.message?.startsWith('CONFIG_') || err.message?.includes('ADMIN_MFA_NOT_CONFIGURED')) throw err;
    throw new Error(`AUTH_VALIDATION_FAILED: ${err?.message || 'Token verification failed'}`);
  }
}

export function createErrorResponse(messageOrError: string | any, status: number) {
  const message = typeof messageOrError === 'string' ? messageOrError : (messageOrError?.message || String(messageOrError));
  const errStatus = typeof messageOrError === 'object' && typeof messageOrError?.status === 'number' ? messageOrError.status : status;
  const effectiveStatus = message.includes('ADMIN_MFA_NOT_CONFIGURED') ? 503 : errStatus;
  return NextResponse.json(
    {
      error: message,
      timestamp: new Date().toISOString(),
    },
    { status: effectiveStatus }
  );
}

/** 사람 세션이 없는 트리거(웹훅·크론)가 남기는 감사 기록의 주체 */
export const SYSTEM_ACTOR = { uid: 'system', email: 'system@cobil' } as const;

/**
 * 감사 로그 기록
 */
export async function logAuditEvent(
  action: string,
  adminSession: Pick<AdminSession, 'uid' | 'email'>,
  details: Record<string, any>
): Promise<boolean> {
  try {
    const targetId = details?.targetUid || details?.targetId || details?.paymentId || '-';
    await adminDb.collection('AdminLogs').add({
      admin_uid: adminSession.uid,
      admin_email: adminSession.email,
      action_type: action,
      target_id: String(targetId),
      details: typeof details === 'string' ? details : JSON.stringify(details ?? {}),
      created_at: FieldValue.serverTimestamp(),
    });
    return true;
  } catch (error) {
    console.error(`[AUDIT_LOG_ERROR] Failed to log ${action}:`, error);
    return false;
  }
}
