import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { getMfaPrivateDocRef } from '@/lib/auth/adminMfaStore';
import { checkRateLimit } from '@/lib/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const session = await verifyAdmin(req, { mfaPending: true });

    const rl = await checkRateLimit(`admin_mfa_reset_${session.uid}`, 10, 900);
    if (!rl.success) {
      return createErrorResponse('RATE_LIMIT_EXCEEDED: Too many reset requests.', 429);
    }

    if (session.superAdmin !== true) {
      return createErrorResponse('AUTH_FORBIDDEN: Only superAdmin can reset MFA.', 403);
    }

    if (session.mfa?.outcome !== 'ok') {
      return createErrorResponse('AUTH_MFA_REQUIRED: Reset requires verified MFA session.', 401);
    }

    let body: any;
    try {
      body = await req.json();
    } catch {
      return createErrorResponse('INVALID_JSON: Failed to parse request body.', 400);
    }

    const targetUid = typeof body?.targetUid === 'string' ? body.targetUid.trim() : '';
    if (!targetUid) {
      return createErrorResponse('INVALID_REQUEST: targetUid is required.', 400);
    }

    if (targetUid === session.uid) {
      return createErrorResponse('AUTH_FORBIDDEN: Cannot reset own MFA. Use re-enrollment instead.', 403);
    }

    const targetDoc = await adminDb.collection('Admins').doc(targetUid).get();
    if (!targetDoc.exists) {
      return createErrorResponse('NOT_FOUND: Target admin does not exist.', 404);
    }

    await getMfaPrivateDocRef(targetUid).delete();

    await adminDb.collection('Admins').doc(targetUid).update({
      mfa_enabled: false,
      mfa_enrolled_at: FieldValue.delete(),
    });

    await logAuditEvent('ADMIN_MFA_RESET', session, { targetUid });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    const message = error.message || 'RESET_FAILED';
    const status = message.includes('AUTH_FORBIDDEN') ? 403 : message.includes('AUTH') ? 401 : 500;
    return createErrorResponse(message, status);
  }
}
