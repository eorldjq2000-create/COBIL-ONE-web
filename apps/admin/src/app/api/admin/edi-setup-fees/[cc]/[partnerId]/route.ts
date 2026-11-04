import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';
import { isFeeState, checkFeeTransition } from '@/lib/ediSetupFeePolicy';

export const runtime = 'nodejs';

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ cc: string; partnerId: string }> }
) {
  try {
    const adminSession = await verifyAdmin(req);
    if (!adminSession.superAdmin) {
      return createErrorResponse('AUTH_FORBIDDEN: Only superAdmin can change EDI setup fees.', 403);
    }

    const rateLimit = await checkRateLimit(`admin_edi_setup_fee_${adminSession.uid}`, 30, 60);
    if (!rateLimit.success) {
      return createErrorResponse('RATE_LIMIT_EXCEEDED: Rate limit exceeded.', 429);
    }

    const { cc, partnerId } = await params;
    if (
      typeof cc !== 'string' ||
      typeof partnerId !== 'string' ||
      cc.length < 1 ||
      cc.length > 128 ||
      partnerId.length < 1 ||
      partnerId.length > 128 ||
      cc.includes('/') ||
      partnerId.includes('/')
    ) {
      return createErrorResponse('INVALID_PATH: Invalid cc or partnerId.', 400);
    }

    let body: any;
    try {
      body = await req.json();
    } catch {
      return createErrorResponse('INVALID_BODY: Failed to parse request body as JSON.', 400);
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return createErrorResponse('INVALID_BODY: Request body must be an object.', 400);
    }

    const allowedKeys = new Set(['state', 'note', 'reason']);
    for (const key of Object.keys(body)) {
      if (!allowedKeys.has(key)) {
        return createErrorResponse(`FIELD_NOT_ALLOWED: Field "${key}" is not allowed.`, 400);
      }
    }

    if (!('state' in body) || !isFeeState(body.state)) {
      return createErrorResponse('INVALID_STATE: Invalid state value.', 400);
    }
    const targetState = body.state;

    if ('note' in body) {
      if (typeof body.note !== 'string' || body.note.trim().length > 200) {
        return createErrorResponse('INVALID_NOTE: Note must be a string up to 200 characters.', 400);
      }
    }
    const note = typeof body.note === 'string' ? body.note : undefined;

    if ('reason' in body) {
      if (typeof body.reason !== 'string') {
        return createErrorResponse('INVALID_REASON: Reason must be a string.', 400);
      }
    }
    const reason = typeof body.reason === 'string' ? body.reason : undefined;

    const ref = adminDb.collection('Companies').doc(cc).collection('EdiPartners').doc(partnerId);

    const txResult = await adminDb.runTransaction(async (tx) => {
      const docSnap = await tx.get(ref);
      if (!docSnap.exists) {
        return { status: 404, code: 'PARTNER_NOT_FOUND', message: 'Partner document not found.' };
      }
      const data = docSnap.data();
      if (data?.archived_at != null) {
        return { status: 404, code: 'PARTNER_NOT_FOUND', message: 'Partner is archived.' };
      }

      const fromState = data?.setup_fee?.state;
      if (!isFeeState(fromState)) {
        return { status: 409, code: 'INVALID_FEE_TRANSITION', message: 'Current setup_fee state is invalid.' };
      }

      const transition = checkFeeTransition(fromState, targetState, data?.status || '');
      if (!transition.ok) {
        return {
          status: 409,
          code: transition.code,
          message: `Transition from ${fromState} to ${targetState} is invalid.`,
        };
      }

      if (transition.kind === 'NOOP') {
        return { status: 200, changed: false, from: fromState, to: fromState, kind: 'NOOP' };
      }

      if (transition.kind === 'ROLLBACK') {
        if (!reason || reason.trim().length === 0 || reason.trim().length > 200) {
          return { status: 400, code: 'REASON_REQUIRED', message: 'Reason required for rollback (1-200 characters).' };
        }
      }

      const nowMs = Date.now();
      const updateData: Record<string, any> = {
        'setup_fee.state': targetState,
        'setup_fee.changed_at': nowMs,
        'setup_fee.changed_by': adminSession.uid,
      };
      if (note !== undefined) {
        updateData['setup_fee.note'] = note.trim();
      }

      tx.update(ref, updateData);

      return {
        status: 200,
        changed: true,
        from: fromState,
        to: targetState,
        kind: transition.kind,
      };
    });

    if (txResult.status !== 200) {
      return createErrorResponse(`${txResult.code}: ${txResult.message}`, txResult.status);
    }

    if (txResult.changed) {
      const auditDetails: Record<string, any> = {
        targetId: `${cc}/${partnerId}`,
        company_code: cc,
        partner_id: partnerId,
        from: txResult.from,
        to: txResult.to,
      };
      if (txResult.kind === 'ROLLBACK' && reason) {
        auditDetails.reason = reason.trim();
      }
      await logAuditEvent('EDI_SETUP_FEE_STATE', adminSession, auditDetails);
    }

    return NextResponse.json({
      success: true,
      company_code: cc,
      partner_id: partnerId,
      from: txResult.from,
      to: txResult.to,
      changed: txResult.changed,
    });
  } catch (error: any) {
    const msg = error?.message || 'INTERNAL_ERROR';
    const status = msg.includes('AUTH_FORBIDDEN') ? 403 : msg.includes('AUTH') ? 401 : 500;
    return createErrorResponse(msg, status);
  }
}
