import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyAdmin, createErrorResponse } from '@/lib/auth/verifyAdmin';

export async function POST(req: Request) {
  try {
    // 1. Verify admin session via Bearer token (Fail-Closed)
    const adminSession = await verifyAdmin(req);

    // 2. Parse request body
    const body = await req.json();
    const actionType = body.actionType || body.action_type;
    const targetId = body.targetId ?? body.target_id ?? '';
    const details = body.details ?? '';

    if (!actionType || typeof actionType !== 'string') {
      return createErrorResponse('INVALID_REQUEST: actionType is required.', 400);
    }

    // 3. Write to AdminLogs via Admin SDK using verified session identity
    // (Never trust admin_uid / admin_email from request body)
    const docRef = await adminDb.collection('AdminLogs').add({
      admin_uid: adminSession.uid,
      admin_email: adminSession.email,
      action_type: actionType,
      target_id: String(targetId),
      details: String(details),
      created_at: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({
      success: true,
      id: docRef.id,
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    const message = error.message || 'AUDIT_LOG_FAILED';
    const status = message.includes('AUTH_FORBIDDEN') ? 403 : message.includes('AUTH') ? 401 : 400;
    return createErrorResponse(message, status);
  }
}
