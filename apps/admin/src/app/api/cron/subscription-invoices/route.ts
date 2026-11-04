import { withCronRun } from '@/lib/cron/withCronRun';
import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { constantTimeCompare, createErrorResponse, logAuditEvent, SYSTEM_ACTOR } from '@/lib/auth/verifyAdmin';
import { issueSubscriptionInvoice } from '@/lib/subscriptionInvoice/service';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function handleCron(req: Request) {
  try {
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret) {
      console.error('[CRON_SUB_INVOICE] CRON_SECRET not configured');
      return createErrorResponse('CONFIG_ERROR', 500);
    }

    const authHeader = req.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return createErrorResponse('AUTH_MISSING', 401);
    }

    const token = authHeader.slice(7).trim();
    if (!constantTimeCompare(token, cronSecret)) {
      return createErrorResponse('AUTH_FAILED', 401);
    }

    const paymentsSnap = await adminDb
      .collection('payments')
      .where('status', 'in', ['PAID', 'paid'])
      .limit(50)
      .get();

    let processed = 0;
    let issued = 0;
    let blocked = 0;
    let waiting_config = 0;
    let failed = 0;

    for (const doc of paymentsSnap.docs) {
      const payment_id = doc.id;
      const invSnap = await adminDb.collection('SubscriptionInvoices').doc(payment_id).get();

      if (invSnap.exists) {
        const invData = invSnap.data() || {};
        if (invData.status === 'ISSUED') {
          continue; // 이미 발행 완료된 건은 건너뜀 (멱등성)
        }
      }

      processed++;
      const res = await issueSubscriptionInvoice(payment_id, { actor: 'CRON' });

      if (res.ok && res.status === 'ISSUED') {
        issued++;
      } else if (res.status === 'BLOCKED_NO_BIZINFO') {
        blocked++;
      } else if (res.status === 'PROVIDER_NOT_CONFIGURED') {
        waiting_config++;
      } else {
        failed++;
      }
    }

    await logAuditEvent('CRON_SUBSCRIPTION_INVOICES', SYSTEM_ACTOR, {
      processed,
      issued,
      blocked,
      waiting_config,
      failed,
      executed_at: new Date().toISOString(),
    });

    return NextResponse.json({
      success: true,
      processed,
      issued,
      blocked,
      waiting_config,
      failed,
    });
  } catch (error) {
    console.error('[CRON_SUB_INVOICE_ERROR]', error);
    return createErrorResponse('CRON_JOB_FAILED', 500);
  }
}

export const GET = withCronRun('subscription-invoices', handleCron);
export const POST = withCronRun('subscription-invoices', handleCron);
