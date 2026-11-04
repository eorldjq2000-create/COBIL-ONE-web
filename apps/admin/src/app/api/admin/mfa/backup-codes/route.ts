import { NextResponse } from 'next/server';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import {
  isAdminMfaConfigured,
  generateBackupCodes,
  hashBackupCode,
} from '@/lib/auth/adminMfa';
import {
  getMfaPrivateDocRef,
  getAdminMfaPrivateDoc,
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

    const rl = await checkRateLimit(`admin_mfa_backup_codes_${session.uid}`, 10, 900);
    if (!rl.success) {
      return createErrorResponse('RATE_LIMIT_EXCEEDED: Too many requests.', 429);
    }

    if (session.mfa?.outcome !== 'ok') {
      return createErrorResponse(
        'AUTH_MFA_REQUIRED: Backup code regeneration requires verified MFA session.',
        401
      );
    }

    const mfaData = await getAdminMfaPrivateDoc(session.uid);
    if (!mfaData || !mfaData.secret_enc) {
      return createErrorResponse('INVALID_REQUEST: Admin has not enrolled MFA.', 400);
    }

    const backupCodes = generateBackupCodes(10);
    const hashes = backupCodes.map((c) => hashBackupCode(c));

    await getMfaPrivateDocRef(session.uid).update({
      backup_code_hashes: hashes,
    });

    await logAuditEvent('ADMIN_MFA_BACKUP_REGEN', session, { targetUid: session.uid });

    return NextResponse.json({
      backupCodes,
    });
  } catch (error: any) {
    const message = error.message || 'BACKUP_CODES_FAILED';
    const status = message.includes('AUTH_FORBIDDEN') ? 403 : message.includes('AUTH') ? 401 : 500;
    return createErrorResponse(message, status);
  }
}
