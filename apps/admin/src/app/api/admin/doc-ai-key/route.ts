import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';
import {
  DOC_AI_KEY_FIELD,
  DOC_AI_PREV_FIELD,
  validateDocAiKey,
  keyFingerprint,
  planKeyRotation,
} from '@/lib/docAiConfigPolicy';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  let adminSession;
  try {
    adminSession = await verifyAdmin(req);
  } catch (err: any) {
    const msg = err.message || 'AUTH_FAILED';
    const status = msg.includes('AUTH_FORBIDDEN') ? 403 : msg.includes('AUTH') ? 401 : 500;
    return createErrorResponse(msg, status);
  }

  if (adminSession.superAdmin !== true) {
    return createErrorResponse('AUTH_FORBIDDEN: Super admin privileges required for document AI key.', 403);
  }

  const rateLimit = await checkRateLimit(`admin_doc_ai_key_${adminSession.uid}`, 10, 3600);
  if (!rateLimit.success) {
    return NextResponse.json({ error: 'RATE_LIMIT_EXCEEDED', limit: rateLimit.limit }, { status: 429 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return createErrorResponse('INVALID_JSON', 400);
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return createErrorResponse('INVALID_REQUEST', 400);
  }

  const keys = Object.keys(body);

  if (body.action === 'set') {
    if (keys.length !== 2 || !keys.includes('action') || !keys.includes('key')) {
      return createErrorResponse('INVALID_REQUEST', 400);
    }
    if (typeof body.key !== 'string') {
      return createErrorResponse('INVALID_REQUEST', 400);
    }
    const valResult = validateDocAiKey(body.key);
    if (!valResult.ok) {
      return createErrorResponse((valResult as any).code || 'INVALID_DOC_AI_KEY', 400);
    }

    try {
      const ref = adminDb.collection('system_config').doc('global_apis');
      const txResult = await adminDb.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const data = snap.exists ? (snap.data() || {}) : {};
        const curKey = data[DOC_AI_KEY_FIELD];
        const curPrev = data[DOC_AI_PREV_FIELD];
        const plan = planKeyRotation({ key: curKey, prev: curPrev }, body.key);

        if (plan.action === 'CONFLICT') {
          return { status: 409 as const, code: 'PREVIOUS_KEY_STILL_IN_USE' as const };
        }
        if (plan.action === 'NOOP') {
          return { status: 200 as const, changed: false as const };
        }
        tx.set(ref, plan.set, { merge: true });
        const has_prev = Boolean(
          plan.set[DOC_AI_PREV_FIELD] ||
            (typeof curPrev === 'string' && curPrev.trim().length > 0)
        );
        return { status: 200 as const, changed: true as const, has_prev };
      });

      if (txResult.status === 409) {
        return createErrorResponse(txResult.code, 409);
      }

      if (!txResult.changed) {
        return NextResponse.json({ success: true, changed: false });
      }

      await logAuditEvent('DOC_AI_KEY_ROTATED', adminSession, {
        changed: true,
        hadPrev: txResult.has_prev,
      });

      return NextResponse.json({
        success: true,
        changed: true,
        has_prev: txResult.has_prev,
      });
    } catch {
      return createErrorResponse('DOC_AI_KEY_FAILED', 500);
    }
  }

  if (body.action === 'discard_prev') {
    if (keys.length !== 1 || keys[0] !== 'action') {
      return createErrorResponse('INVALID_REQUEST', 400);
    }

    try {
      const ref = adminDb.collection('system_config').doc('global_apis');
      const snap = await ref.get();
      const data = snap.exists ? (snap.data() || {}) : {};
      const prev = data[DOC_AI_PREV_FIELD];

      if (typeof prev !== 'string' || prev.trim().length === 0) {
        return NextResponse.json({ success: true, discarded: false });
      }

      const fp = keyFingerprint(prev);
      const countSnap = await adminDb
        .collectionGroup('KnowledgeStore')
        .where('key_fp', '==', fp)
        .count()
        .get();

      if (countSnap.data().count > 0) {
        return createErrorResponse('PREVIOUS_KEY_IN_USE', 409);
      }

      await ref.update({ [DOC_AI_PREV_FIELD]: FieldValue.delete() });
      await logAuditEvent('DOC_AI_PREV_KEY_DISCARDED', adminSession, {});

      return NextResponse.json({ success: true, discarded: true });
    } catch {
      return createErrorResponse('DOC_AI_KEY_FAILED', 500);
    }
  }

  return createErrorResponse('INVALID_REQUEST', 400);
}
