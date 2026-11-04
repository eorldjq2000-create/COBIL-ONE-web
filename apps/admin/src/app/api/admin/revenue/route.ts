import { NextRequest, NextResponse } from 'next/server';
import { verifyAdmin, createErrorResponse } from '@/lib/auth/verifyAdmin';
import { getKstMonthRange } from '@/lib/revenue/dateHelpers';
import {
  getRecentMonthlySnapshots,
  getMonthlySnapshot,
  computeMonthlySnapshotFromDb,
  saveMonthlySnapshot,
} from '@/lib/revenue/snapshot';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    await verifyAdmin(req);

    const now = new Date();
    const currentKstMonth = getKstMonthRange(now).yearMonth;

    // 1. 최근 12개월 스냅샷 목록 확보
    const history = await getRecentMonthlySnapshots(12);

    // 2. 당월 스냅샷 확보 (없으면 계산)
    let currentSnap = history.find((s) => s.month === currentKstMonth);
    if (!currentSnap) {
      currentSnap = await getMonthlySnapshot(currentKstMonth);
      if (!currentSnap) {
        currentSnap = await computeMonthlySnapshotFromDb(currentKstMonth);
        await saveMonthlySnapshot(currentSnap, false);
      }
    }

    const kpi = {
      mrr: currentSnap.mrr,
      arr: currentSnap.arr,
      net_new_mrr: currentSnap.net_new_mrr,
      churn_rate: currentSnap.churn_rate,
      trial_conversion_rate: currentSnap.trial_conversion_rate,
      refund_amount: currentSnap.refund_amount,
      refund_count: currentSnap.refund_count,
      net_revenue: currentSnap.net_revenue,
      gross_revenue: currentSnap.gross_revenue,
      active_companies_count: currentSnap.active_companies_count,
      current_month: currentKstMonth,
    };

    return NextResponse.json({
      success: true,
      kpi,
      history,
      module_breakdown: currentSnap.module_breakdown || {},
      current_month: currentKstMonth,
    });
  } catch (error) {
    console.error('[ADMIN_REVENUE_GET_ERROR] Failed to fetch revenue metrics:', error);
    return createErrorResponse('INTERNAL_SERVER_ERROR: Failed to retrieve revenue metrics.', 500);
  }
}
