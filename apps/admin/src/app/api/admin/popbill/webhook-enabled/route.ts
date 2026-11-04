import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { authorizePopbill, requireStepUp } from '@/lib/popbillGuard';
import { GLOBAL_APIS, POPBILL_FIELDS, WEBHOOK_GATE_RESULT } from '@/lib/popbillConfig';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const auth = await authorizePopbill(req, { superAdmin: true, rateKey: 'webhook' });
    if ('res' in auth) {
      return auth.res;
    }
    const session = auth.session;

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return createErrorResponse('INVALID_REQUEST: Invalid webhook enabled request.', 400);
    }

    if (
      typeof body !== 'object' ||
      body === null ||
      Array.isArray(body) ||
      Object.keys(body).length !== 1 ||
      !('action' in body) ||
      ((body as { action?: unknown }).action !== 'enable' &&
        (body as { action?: unknown }).action !== 'disable')
    ) {
      return createErrorResponse('INVALID_REQUEST: Invalid webhook enabled request.', 400);
    }

    const action = (body as { action: 'enable' | 'disable' }).action;

    let targetValue: boolean;
    if (action === 'enable') {
      const stepUpErr = requireStepUp(session, Date.now());
      if (stepUpErr) {
        return stepUpErr;
      }

      if (WEBHOOK_GATE_RESULT === 'NONE') {
        return createErrorResponse(
          'WEBHOOK_GATE_NOT_PASSED: Webhook signature or IP proof has not been confirmed.',
          409
        );
      }

      targetValue = true;
    } else {
      targetValue = false;
    }

    const ref = adminDb.collection(GLOBAL_APIS.collection).doc(GLOBAL_APIS.doc);
    await ref.set({ [POPBILL_FIELDS.webhookEnabled]: targetValue }, { merge: true });

    await logAuditEvent('POPBILL_WEBHOOK_ENABLED_CHANGED', session, {
      action,
      gate_result: WEBHOOK_GATE_RESULT,
    });

    return NextResponse.json(
      {
        success: true,
        webhook_enabled: targetValue,
      },
      { status: 200 }
    );
  } catch {
    return createErrorResponse('POPBILL_UPDATE_FAILED', 500);
  }
}
