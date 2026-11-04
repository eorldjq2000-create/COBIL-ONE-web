import { NextRequest, NextResponse } from 'next/server';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';
import { getKstMonthRange } from '@/lib/revenue/dateHelpers';
import {
  computeMonthlySnapshotFromDb,
  saveMonthlySnapshot,
} from '@/lib/revenue/snapshot';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  let adminSession;
  try {
    adminSession = await verifyAdmin(req);
  } catch (err) {
    console.error('[REVENUE_RECALCULATE_AUTH_FAIL]', err);
    return createErrorResponse('AUTH_FAILED: Authentication required.', 401);
  }

  if (!adminSession.superAdmin) {
    return createErrorResponse('AUTH_FORBIDDEN: Only superAdmin can trigger revenue recalculation.', 403);
  }

  const rateLimitKey = `recalc_rev_${adminSession.uid}`;
  const rateLimit = await checkRateLimit(rateLimitKey, 10, 300);
  if (!rateLimit.success) {
    return createErrorResponse('RATE_LIMIT_EXCEEDED: Recalculate rate limit reached.', 429);
  }

  try {
    const body = await req.json().catch(() => ({}));
    const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';

    if (!reason || reason.length < 5) {
      return createErrorResponse('INVALID_REQUEST: Valid reason (minimum 5 characters) is mandatory.', 400);
    }

    const currentMonth = getKstMonthRange(new Date()).yearMonth;
    const targetMonth = typeof body?.month === 'string' && /^\d{6}$/.test(body.month)
      ? body.month
      : currentMonth;

    const snapshot = await computeMonthlySnapshotFromDb(targetMonth);
    await saveMonthlySnapshot(snapshot, true);

    await logAuditEvent('REVENUE_RECALCULATE', adminSession, {
      month: targetMonth,
      reason,
      recalculatedMrr: snapshot.mrr,
      recalculatedNetRevenue: snapshot.net_revenue,
      recalculatedAt: new Date().toISOString(),
      status: 'SUCCESS',
    });

    return NextResponse.json({
      success: true,
      month: targetMonth,
      snapshot,
      message: 'Revenue metrics recalculated successfully.',
    });
  } catch (error) {
    console.error('[REVENUE_RECALCULATE_ERROR] Recalculation failed:', error);
    return createErrorResponse('INTERNAL_SERVER_ERROR: Revenue recalculation failed.', 500);
  }
}
