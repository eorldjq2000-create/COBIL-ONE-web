import { NextResponse } from 'next/server';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { isAdminMfaConfigured } from '@/lib/auth/adminMfa';
import {
  verifyAdminMfaAttempt,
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

    const rl = await checkRateLimit(`admin_mfa_verify_${session.uid}`, 10, 900);
    if (!rl.success) {
      return createErrorResponse('RATE_LIMIT_EXCEEDED: Too many verify requests.', 429);
    }

    let body: any;
    try {
      body = await req.json();
    } catch {
      return createErrorResponse('INVALID_JSON: Failed to parse request body.', 400);
    }

    const rawCode = typeof body?.code === 'string' ? body.code.trim() : '';
    if (!rawCode) {
      return createErrorResponse('INVALID_REQUEST: Code is required.', 400);
    }

    let result;
    try {
      result = await verifyAdminMfaAttempt(session.uid, rawCode, Date.now());
    } catch (err: any) {
      if (err.message === 'ADMIN_MFA_DECRYPT_FAILED') {
        return createErrorResponse('ADMIN_MFA_DECRYPT_FAILED', 500);
      }
      throw err;
    }

    if (result.outcome === 'not_enrolled') {
      return createErrorResponse('INVALID_REQUEST: MFA is not enrolled for this admin.', 400);
    }

    if (result.outcome === 'locked') {
      return createErrorResponse('ACCOUNT_LOCKED: 10 consecutive failed attempts. Account locked for 15 minutes.', 429);
    }

    if (result.outcome === 'success') {
      const authTime = session.authTime || Math.floor(Date.now() / 1000);
      await setAdminMfaClaim(session.uid, authTime);
      await logAuditEvent('ADMIN_MFA_VERIFY', session, { targetUid: session.uid, method: result.method });
      return NextResponse.json({
        refreshToken: true,
        backupCodesLeft: result.backupCodesLeft ?? 0,
      });
    }

    await logAuditEvent('ADMIN_MFA_VERIFY_FAIL', session, { targetUid: session.uid, method: result.method });
    if (result.isLockout) {
      return createErrorResponse('ACCOUNT_LOCKED: 10 consecutive failed attempts. Account locked for 15 minutes.', 429);
    }
    return createErrorResponse(
      result.method === 'totp' ? 'INVALID_CODE: Invalid authentication code.' : 'INVALID_CODE: Invalid backup code.',
      400
    );
  } catch (error: any) {
    const message = error.message || 'VERIFY_FAILED';
    const status = message.includes('AUTH_FORBIDDEN') ? 403 : message.includes('AUTH') ? 401 : 500;
    return createErrorResponse(message, status);
  }
}
