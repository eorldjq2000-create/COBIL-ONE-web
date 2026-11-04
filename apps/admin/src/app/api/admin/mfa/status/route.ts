import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse } from '@/lib/auth/verifyAdmin';
import { isAdminMfaConfigured } from '@/lib/auth/adminMfa';
import { getAdminMfaPrivateDoc } from '@/lib/auth/adminMfaStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const session = await verifyAdmin(req, { mfaPending: true });
    const configured = isAdminMfaConfigured();
    const uid = session.uid;

    const adminDoc = await adminDb.collection('Admins').doc(uid).get();
    const adminData = adminDoc.data();
    const enrolled = adminData?.mfa_enabled === true;

    let backupCodesLeft: number | null = null;
    if (enrolled) {
      const mfaData = await getAdminMfaPrivateDoc(uid);
      backupCodesLeft = Array.isArray(mfaData?.backup_code_hashes) ? mfaData.backup_code_hashes.length : null;
    }

    const grace = session.mfa?.grace
      ? {
          msLeft: session.mfa.grace.msLeft,
          loginsLeft: session.mfa.grace.loginsLeft,
        }
      : null;

    const outcome = session.mfa?.outcome || (enrolled ? (configured ? 'challenge' : 'not_configured') : 'enroll');

    return NextResponse.json({
      outcome,
      enrolled,
      configured,
      grace,
      backupCodesLeft,
    });
  } catch (error: any) {
    const message = error.message || 'STATUS_CHECK_FAILED';
    const status = message.includes('AUTH_FORBIDDEN') ? 403 : message.includes('AUTH') ? 401 : 500;
    return createErrorResponse(message, status);
  }
}
