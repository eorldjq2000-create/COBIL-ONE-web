import { withCronRun } from '@/lib/cron/withCronRun';
import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { constantTimeCompare, createErrorResponse, logAuditEvent, SYSTEM_ACTOR } from '@/lib/auth/verifyAdmin';
import { autoApproveOverdueConsumer } from '@/lib/billing/subscriptionRefund';

export const maxDuration = 60;

async function handleGet(req: Request) {
  try {
    // 1. Fail-Closed: Verify CRON_SECRET Environment Variable Presence
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret) {
      console.error('[CRITICAL_SECURITY] CRON_SECRET is not configured in environment variables. Aborting cron execution.');
      return createErrorResponse('CONFIG_ERROR: CRON_SECRET not configured. Cannot proceed.', 500);
    }

    // 2. Authorization Header Verification
    const authHeader = req.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return createErrorResponse('AUTH_MISSING: Authorization Bearer token is required.', 401);
    }

    const providedSecret = authHeader.slice(7).trim();

    // 3. Constant-Time Comparison to Prevent Timing Attacks
    if (!constantTimeCompare(providedSecret, cronSecret)) {
      console.warn('[SECURITY_WARN] Invalid cron secret provided for subscription expiration job.');
      return createErrorResponse('AUTH_FAILED: Invalid cron secret token.', 401);
    }

    // 4. Query Expired Subscriptions for both Users and Companies
    const now = new Date();
    const [expiredUsersSnap, expiredCompaniesSnap] = await Promise.all([
      adminDb
        .collection('Users')
        .where('subscription_end_date', '<=', now)
        .where('subscriptionStatus', '==', 'ACTIVE')
        .get(),
      adminDb
        .collection('Companies')
        .where('subscription_end_date', '<=', now)
        .where('subscriptionStatus', '==', 'ACTIVE')
        .get(),
    ]);

    const allExpiredDocs = [
      ...expiredUsersSnap.docs,
      ...expiredCompaniesSnap.docs,
    ];

    // 5. Batch Update to Expired (Chunked into 500 operations per batch)
    const BATCH_LIMIT = 500;
    const processedCount = allExpiredDocs.length;

    for (let i = 0; i < allExpiredDocs.length; i += BATCH_LIMIT) {
      const chunk = allExpiredDocs.slice(i, i + BATCH_LIMIT);
      const batch = adminDb.batch();

      for (const doc of chunk) {
        batch.update(doc.ref, {
          subscriptionStatus: 'EXPIRED',
          expired_at: now,
          updated_at: now,
        });
      }

      await batch.commit();
    }

    // 6. Audit Trail Recording
    const logged = await logAuditEvent('CRON_EXPIRE_SUBSCRIPTIONS', SYSTEM_ACTOR, {
      processedCount,
      usersCount: expiredUsersSnap.docs.length,
      companiesCount: expiredCompaniesSnap.docs.length,
      executedAt: now,
      status: 'SUCCESS',
    });

    if (!logged) {
      console.error('[CRON_AUDIT_ERROR] Failed to record audit log for subscription expiration job.');
      return createErrorResponse('CRON_AUDIT_LOG_FAILED: Failed to record audit log.', 500);
    }

    console.log(`[CRON_SUCCESS] Expired ${processedCount} total subscriptions (${expiredUsersSnap.docs.length} Users, ${expiredCompaniesSnap.docs.length} Companies) at ${now.toISOString()}`);

    // C3: 소비자 청약철회 24시간 미처리 자동 승인 (실패 시 무시)
    let autoApproveResult = null;
    try {
      autoApproveResult = await autoApproveOverdueConsumer(now, 3);
    } catch (e: any) {
      console.error('[CRON_AUTO_APPROVE_ERROR]', e.message);
    }

    return NextResponse.json({
      success: true,
      message: 'Cron job completed successfully.',
      processedCount,
      usersCount: expiredUsersSnap.docs.length,
      companiesCount: expiredCompaniesSnap.docs.length,
      autoApprove: autoApproveResult,
      timestamp: now.toISOString(),
    });
  } catch (error: any) {
    const message = error.message || 'CRON_JOB_FAILED';
    const status = message.includes('CONFIG') ? 500 : message.includes('AUTH') ? 401 : 500;
    console.error(`[CRON_FATAL] ${message}`, error);
    return createErrorResponse(message, status);
  }
}


export const GET = withCronRun('expire-subscriptions', handleGet);
