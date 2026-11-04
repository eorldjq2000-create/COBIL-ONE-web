import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DLQ_ID_REGEX = /^[A-Za-z0-9_-]{1,128}$/;

function validateResolvePayload(body: unknown): { success: true; data: { dlqItemId: string } } | { success: false } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { success: false };
  }
  const keys = Object.keys(body);
  if (keys.length !== 1 || keys[0] !== 'dlqItemId') {
    return { success: false };
  }
  const val = (body as Record<string, unknown>).dlqItemId;
  if (typeof val !== 'string' || !DLQ_ID_REGEX.test(val)) {
    return { success: false };
  }
  return { success: true, data: { dlqItemId: val } };
}

export async function POST(req: Request) {
  try {
    const session = await verifyAdmin(req);

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return createErrorResponse('INVALID_JSON: Failed to parse request body.', 400);
    }

    const parseResult = validateResolvePayload(rawBody);
    if (!parseResult.success) {
      return createErrorResponse('INVALID_PAYLOAD: Strict schema validation failed.', 400);
    }

    const { dlqItemId } = parseResult.data;
    const docRef = adminDb.collection('System_DLQ').doc(dlqItemId);

    const outcome = await adminDb.runTransaction(async (transaction) => {
      const snap = await transaction.get(docRef);
      if (!snap.exists) {
        return { status: 'not_found' as const };
      }
      const data = snap.data();
      const companyCode: string | null = data?.company_code ?? null;
      if (data?.resolved === true) {
        return { status: 'duplicate' as const, companyCode };
      }
      transaction.update(docRef, {
        resolved: true,
        resolved_at: FieldValue.serverTimestamp(),
        resolved_by: session.uid,
      });
      return { status: 'resolved' as const, companyCode };
    });

    if (outcome.status === 'not_found') {
      return createErrorResponse('DLQ_ITEM_NOT_FOUND', 404);
    }
    if (outcome.status === 'duplicate') {
      return NextResponse.json({ ok: true, duplicate: true });
    }

    await logAuditEvent('RESOLVE_DLQ', session, {
      targetId: `System_DLQ/${dlqItemId}`,
      company_code: outcome.companyCode,
    });

    return NextResponse.json({ ok: true, dlqItemId });
  } catch (error: unknown) {
    const err = error as { message?: string };
    const message = err?.message || 'ADMIN_DLQ_RESOLVE_FAILED';
    const status = message.includes('AUTH_FORBIDDEN') ? 403 : message.includes('AUTH') ? 401 : 500;
    return createErrorResponse(message, status);
  }
}
