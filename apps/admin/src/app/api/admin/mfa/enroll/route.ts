import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import {
  isAdminMfaConfigured,
  decryptMfaSecret,
  matchTotpStep,
  generateBackupCodes,
  hashBackupCode,
} from '@/lib/auth/adminMfa';
import { PENDING_TTL_MS, toMillis } from '@/lib/auth/adminMfaPolicy';
import {
  getMfaPrivateDocRef,
  getAdminMfaPrivateDoc,
  setAdminMfaClaim,
} from '@/lib/auth/adminMfaStore';
import { checkRateLimit } from '@/lib/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const session = await verifyAdmin(req, { mfaPending: true });

    if (!isAdminMfaConfigured()) {
      return createErrorResponse('ADMIN_MFA_NOT_CONFIGURED', 503);
    }

    const rl = await checkRateLimit(`admin_mfa_enroll_${session.uid}`, 10, 900);
    if (!rl.success) {
      return createErrorResponse('RATE_LIMIT_EXCEEDED: Too many enroll requests.', 429);
    }

    let body: any;
    try {
      body = await req.json();
    } catch {
      return createErrorResponse('INVALID_JSON: Failed to parse request body.', 400);
    }

    const code = typeof body?.code === 'string' ? body.code.trim() : '';
    if (!code || !/^\d{6}$/.test(code)) {
      return createErrorResponse('INVALID_REQUEST: 6-digit verification code is required.', 400);
    }

    const mfaData = await getAdminMfaPrivateDoc(session.uid);
    if (!mfaData?.pending_secret_enc || !mfaData?.pending_created_at) {
      return createErrorResponse('INVALID_REQUEST: No pending MFA setup found.', 400);
    }

    const createdAtMs = toMillis(mfaData.pending_created_at);
    if (!createdAtMs || Date.now() - createdAtMs > PENDING_TTL_MS) {
      return createErrorResponse('EXPIRED: Pending setup has expired. Please run setup again.', 400);
    }

    let plainSecret: string;
    try {
      plainSecret = decryptMfaSecret(mfaData.pending_secret_enc);
    } catch {
      return createErrorResponse('ADMIN_MFA_DECRYPT_FAILED', 500);
    }

    const step = matchTotpStep(plainSecret, code, Date.now(), 1);
    if (step === null) {
      // 거부는 쓰기 0회
      return createErrorResponse('INVALID_CODE: Verification code does not match.', 400);
    }

    const backupCodes = generateBackupCodes(10);
    const backupCodeHashes = backupCodes.map((c) => hashBackupCode(c));

    await getMfaPrivateDocRef(session.uid).set(
      {
        secret_enc: mfaData.pending_secret_enc,
        pending_secret_enc: null,
        pending_created_at: null,
        backup_code_hashes: backupCodeHashes,
        last_totp_step: step,
        fail_count: 0,
        locked_until: null,
      },
      { merge: true }
    );

    await adminDb.collection('Admins').doc(session.uid).update({
      mfa_enabled: true,
      mfa_enrolled_at: FieldValue.serverTimestamp(),
    });

    const authTime = session.authTime || Math.floor(Date.now() / 1000);
    await setAdminMfaClaim(session.uid, authTime);

    await logAuditEvent('ADMIN_MFA_ENROLL', session, { targetUid: session.uid });

    return NextResponse.json({
      backupCodes,
      refreshToken: true,
    });
  } catch (error: any) {
    const message = error.message || 'ENROLL_FAILED';
    const status = message.includes('AUTH_FORBIDDEN') ? 403 : message.includes('AUTH') ? 401 : 500;
    return createErrorResponse(message, status);
  }
}
