import type { PoolClient } from 'pg';
import { parseKstMonth } from './kstDate';
import { checkAnalyticsAuthz } from './authz';
import { EXCLUDED_SALES_ORDER_STATUSES } from './status';
import type { OverviewResponse, DailyOverviewPoint } from './types';

export async function getOverviewAnalytics(
  client: PoolClient,
  companyId: string,
  memberId: string,
  branchId?: string | null,
  monthParam?: string | null
): Promise<OverviewResponse> {
  const authz = await checkAnalyticsAuthz(client, companyId, memberId, branchId);
  const kst = parseKstMonth(monthParam);
  const effectiveBranch = authz.isBranchUser ? branchId : null;

  // 1. 월 전체 수주 집계
  const salesRes = await client.query(
    `SELECT
       coalesce(sum(total_amount_krw), 0)::text AS total,
       count(*)::int AS count
     FROM app.sales_order
     WHERE company_id = $1
       AND ($5::uuid IS NULL OR branch_id = $5::uuid)
       AND cancelled_at IS NULL
       AND NOT (status = ANY($4::text[]))
       AND created_at >= $2 AND created_at < $3`,
    [companyId, kst.startUtc, kst.endUtc, EXCLUDED_SALES_ORDER_STATUSES, effectiveBranch]
  );
  const salesTotal = salesRes.rows[0]?.total ?? '0';
  const salesCount = salesRes.rows[0]?.count ?? 0;

  // 2. 일별 수주 집계
  const salesDailyRes = await client.query(
    `SELECT
       to_char(created_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD') AS day_str,
       coalesce(sum(total_amount_krw), 0)::text AS day_total
     FROM app.sales_order
     WHERE company_id = $1
       AND ($5::uuid IS NULL OR branch_id = $5::uuid)
       AND cancelled_at IS NULL
       AND NOT (status = ANY($4::text[]))
       AND created_at >= $2 AND created_at < $3
     GROUP BY 1`,
    [companyId, kst.startUtc, kst.endUtc, EXCLUDED_SALES_ORDER_STATUSES, effectiveBranch]
  );
  const salesDailyMap = new Map<string, string>();
  for (const row of salesDailyRes.rows) {
    salesDailyMap.set(row.day_str, row.day_total);
  }

  // 3. 지출 집계 (권한 있는 경우에만)
  let expTotal = '0';
  let expCount = 0;
  const expDailyMap = new Map<string, string>();

  if (!authz.expensesHidden) {
    const expRes = await client.query(
      `SELECT
         coalesce(sum(el.amount_krw + el.tax_amount_krw), 0)::text AS total,
         count(distinct ec.id)::int AS count
       FROM app.expense_claim ec
       JOIN app.expense_line el ON el.expense_claim_id = ec.id
       WHERE ec.company_id = $1
         AND ($4::uuid IS NULL OR ec.branch_id = $4::uuid)
         AND ec.cancelled_at IS NULL
         AND el.cancelled_at IS NULL
         AND ec.status NOT IN ('REJECTED', 'CANCELLED')
         AND ec.created_at >= $2 AND ec.created_at < $3`,
      [companyId, kst.startUtc, kst.endUtc, effectiveBranch]
    );
    expTotal = expRes.rows[0]?.total ?? '0';
    expCount = expRes.rows[0]?.count ?? 0;

    const expDailyRes = await client.query(
      `SELECT
         to_char(ec.created_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD') AS day_str,
         coalesce(sum(el.amount_krw + el.tax_amount_krw), 0)::text AS day_total
       FROM app.expense_claim ec
       JOIN app.expense_line el ON el.expense_claim_id = ec.id
       WHERE ec.company_id = $1
         AND ($4::uuid IS NULL OR ec.branch_id = $4::uuid)
         AND ec.cancelled_at IS NULL
         AND el.cancelled_at IS NULL
         AND ec.status NOT IN ('REJECTED', 'CANCELLED')
         AND ec.created_at >= $2 AND ec.created_at < $3
       GROUP BY 1`,
      [companyId, kst.startUtc, kst.endUtc, effectiveBranch]
    );
    for (const row of expDailyRes.rows) {
      expDailyMap.set(row.day_str, row.day_total);
    }
  }

  // 4. 일별 배열 생성
  const daily: DailyOverviewPoint[] = [];
  for (let d = 1; d <= kst.daysInMonth; d++) {
    const dateKey = `${kst.yearMonth}-${String(d).padStart(2, '0')}`;
    daily.push({
      date: dateKey,
      sales: salesDailyMap.get(dateKey) ?? '0',
      ...(authz.expensesHidden ? {} : { expenses: expDailyMap.get(dateKey) ?? '0' }),
    });
  }

  return {
    month: kst.yearMonth,
    sales: {
      total: salesTotal,
      count: salesCount,
    },
    ...(authz.expensesHidden ? {} : { expenses: { total: expTotal, count: expCount } }),
    daily,
    days_in_month: kst.daysInMonth,
    current_day: kst.currentDay,
    ...(authz.salesHidden ? { sales_hidden: true } : {}),
    ...(authz.expensesHidden ? { expenses_hidden: true } : {}),
  };
}
