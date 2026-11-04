import { NextResponse } from 'next/server';
import { randomBytes, createHash } from 'crypto';
import { adminDb } from '@/lib/firebase-admin';
import { createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { authorizePopbill, requireStepUp } from '@/lib/popbillGuard';
import { GLOBAL_APIS, POPBILL_FIELDS } from '@/lib/popbillConfig';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const auth = await authorizePopbill(req, { superAdmin: true, rateKey: 'rotate' });
    if ('res' in auth) {
      return auth.res;
    }
    const session = auth.session;

    const stepUpErr = requireStepUp(session, Date.now());
    if (stepUpErr) {
      return stepUpErr;
    }

    const token = randomBytes(32).toString('hex');
    const hash = createHash('sha256').update(token).digest('hex');

    const ref = adminDb.collection(GLOBAL_APIS.collection).doc(GLOBAL_APIS.doc);
    await ref.set({ [POPBILL_FIELDS.tokenHash]: hash }, { merge: true });

    await logAuditEvent('POPBILL_WEBHOOK_TOKEN_ROTATED', session, {
      changedFields: [POPBILL_FIELDS.tokenHash],
    });

    return NextResponse.json(
      {
        success: true,
        token,
        webhook_path: '/api/finance/tax-invoices/webhook/' + token,
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch {
    return createErrorResponse('POPBILL_UPDATE_FAILED', 500);
  }
}
