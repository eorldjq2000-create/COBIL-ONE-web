import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse } from '@/lib/auth/verifyAdmin';
import {
  isAdminMfaConfigured,
  generateTotpSecret,
  encryptMfaSecret,
  generateOtpAuthUri,
} from '@/lib/auth/adminMfa';
import { ADMIN_MFA_ISSUER } from '@/lib/auth/adminMfaPolicy';
import { getMfaPrivateDocRef } from '@/lib/auth/adminMfaStore';
import { checkRateLimit } from '@/lib/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const session = await verifyAdmin(req, { mfaPending: true });

    if (!isAdminMfaConfigured()) {
      return createErrorResponse('ADMIN_MFA_NOT_CONFIGURED', 503);
    }

    const rl = await checkRateLimit(`admin_mfa_setup_${session.uid}`, 10, 900);
    if (!rl.success) {
      return createErrorResponse('RATE_LIMIT_EXCEEDED: Too many setup requests.', 429);
    }

    const adminDoc = await adminDb.collection('Admins').doc(session.uid).get();
    const isEnrolled = adminDoc.data()?.mfa_enabled === true;
    if (isEnrolled && session.mfa?.outcome !== 'ok') {
      return createErrorResponse('AUTH_MFA_REQUIRED: Re-registration requires verified MFA session.', 401);
    }

    const plainSecret = generateTotpSecret();
    const encryptedSecret = encryptMfaSecret(plainSecret);
    const otpauthUrl = generateOtpAuthUri(session.email || session.uid, ADMIN_MFA_ISSUER, plainSecret);

    await getMfaPrivateDocRef(session.uid).set(
      {
        pending_secret_enc: encryptedSecret,
        pending_created_at: new Date(),
      },
      { merge: true }
    );

    return NextResponse.json({
      otpauthUrl,
      secret: plainSecret,
    });
  } catch (error: any) {
    const message = error.message || 'SETUP_FAILED';
    const status = message.includes('AUTH_FORBIDDEN') ? 403 : message.includes('AUTH') ? 401 : 500;
    return createErrorResponse(message, status);
  }
}
