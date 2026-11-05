import { withCronRun } from '@/lib/cron/withCronRun';
import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { constantTimeCompare, createErrorResponse, logAuditEvent, SYSTEM_ACTOR } from '@/lib/auth/verifyAdmin';
import { issueSubscriptionInvoice } from '@/lib/subscriptionInvoice/service';
import { isPaymentRefundedOrCancelled } from '@/lib/subscriptionInvoice/calculation';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export interface CronRouteDeps {
  db?: any;
}

export async function handleCron(req: Request, deps?: CronRouteDeps) {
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

    const db = deps?.db || adminDb;

    let processed = 0;
    let issued = 0;
    let blocked = 0;
    let waiting_config = 0;
    let failed = 0;
    let skipped_no_company = 0;

    const PAGE_SIZE = 50;
    let lastDoc: any = null;
    let hasMore = true;

    while (hasMore) {
      let query: any = db
        .collection('payments')
        .where('status', 'in', ['success', 'PAID', 'paid'])
        .limit(PAGE_SIZE);

      if (lastDoc && typeof query.startAfter === 'function') {
        query = query.startAfter(lastDoc);
      }

      const paymentsSnap = await query.get();
      const docs = paymentsSnap.docs || [];
      if (docs.length === 0) {
        break;
      }

      for (const doc of docs) {
        const payment_id = doc.id;
        const pData = doc.data() || {};

        // 환불·취소 결제는 건너뜀
        if (isPaymentRefundedOrCancelled(pData)) {
          continue;
        }

        const company_code = pData.company_code || pData.companyCode;
        if (!company_code) {
          skipped_no_company++;
          continue;
        }

        const invSnap = await db.collection('SubscriptionInvoices').doc(payment_id).get();
        if (invSnap.exists) {
          const invData = invSnap.data() || {};
          if (invData.status === 'ISSUED') {
            continue; // 이미 발행 완료된 건은 건너뜀 (멱등성)
          }
        }

        processed++;
        try {
          const res = await issueSubscriptionInvoice(payment_id, { actor: 'CRON' }, deps);

          if (res.ok && res.status === 'ISSUED') {
            issued++;
          } else if (res.status === 'BLOCKED_NO_BIZINFO') {
            blocked++;
          } else if (res.status === 'PROVIDER_NOT_CONFIGURED') {
            waiting_config++;
          } else {
            failed++;
          }
        } catch (itemErr: any) {
          failed++;
          console.error(`[CRON_SUB_INVOICE] Error processing payment ${payment_id}:`, itemErr);
        }
      }

      lastDoc = docs[docs.length - 1];
      if (docs.length < PAGE_SIZE) {
        hasMore = false;
      }
    }

    await logAuditEvent('CRON_SUBSCRIPTION_INVOICES', SYSTEM_ACTOR, {
      processed,
      issued,
      blocked,
      waiting_config,
      failed,
      skipped_no_company,
      executed_at: new Date().toISOString(),
    });

    return NextResponse.json({
      success: true,
      processed,
      issued,
      blocked,
      waiting_config,
      failed,
      skipped_no_company,
    });
  } catch (error) {
    console.error('[CRON_SUB_INVOICE_ERROR]', error);
    return createErrorResponse('CRON_JOB_FAILED', 500);
  }
}

export const GET = withCronRun('subscription-invoices', handleCron);
export const POST = withCronRun('subscription-invoices', handleCron);
