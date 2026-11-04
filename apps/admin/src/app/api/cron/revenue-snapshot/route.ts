import { NextResponse } from 'next/server';
import { constantTimeCompare, createErrorResponse, logAuditEvent, SYSTEM_ACTOR } from '@/lib/auth/verifyAdmin';
import {
  getKstMonthRange,
  getPreviousYearMonth,
} from '@/lib/revenue/dateHelpers';
import {
  getMonthlySnapshot,
  computeMonthlySnapshotFromDb,
  saveMonthlySnapshot,
} from '@/lib/revenue/snapshot';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: Request) {
  try {
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret) {
      console.error('[CRON_REVENUE_FATAL] CRON_SECRET is not configured.');
      return createErrorResponse('CONFIG_ERROR: CRON_SECRET not configured.', 500);
    }

    const authHeader = req.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return createErrorResponse('AUTH_MISSING: Bearer token is required.', 401);
    }

    const token = authHeader.slice(7).trim();
    if (!constantTimeCompare(token, cronSecret)) {
      console.warn('[CRON_REVENUE_WARN] Invalid cron secret provided.');
      return createErrorResponse('AUTH_FAILED: Invalid cron secret token.', 401);
    }

    const now = new Date();
    const currentMonth = getKstMonthRange(now).yearMonth;
    const prevMonth = getPreviousYearMonth(currentMonth);

    // 1. 전월 스냅샷이 미확정 상태라면 확정(finalized) 1회 처리
    let prevFinalized = false;
    const prevSnap = await getMonthlySnapshot(prevMonth);
    if (!prevSnap || !prevSnap.is_finalized) {
      const computedPrev = await computeMonthlySnapshotFromDb(prevMonth);
      computedPrev.is_finalized = true;
      computedPrev.finalized_at = now.toISOString();
      await saveMonthlySnapshot(computedPrev, true);
      prevFinalized = true;
    }

    // 2. 당월 스냅샷 재계산 (is_finalized: false)
    const currentSnap = await computeMonthlySnapshotFromDb(currentMonth);
    currentSnap.is_finalized = false;
    currentSnap.finalized_at = null;
    await saveMonthlySnapshot(currentSnap, true);

    // 3. 감사 로그 기록
    await logAuditEvent('CRON_REVENUE_SNAPSHOT', SYSTEM_ACTOR, {
      currentMonth,
      currentMrr: currentSnap.mrr,
      currentNetRevenue: currentSnap.net_revenue,
      prevMonth,
      prevFinalized,
      executedAt: now.toISOString(),
      status: 'SUCCESS',
    });

    return NextResponse.json({
      success: true,
      currentMonth,
      currentMrr: currentSnap.mrr,
      currentNetRevenue: currentSnap.net_revenue,
      prevMonthFinalized: prevFinalized,
      timestamp: now.toISOString(),
    });
  } catch (error) {
    console.error('[CRON_REVENUE_ERROR] Cron execution failed:', error);
    return createErrorResponse('CRON_JOB_FAILED', 500);
  }
}
