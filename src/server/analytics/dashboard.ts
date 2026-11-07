import type { PoolClient } from 'pg';
import { parseKstMonth } from './kstDate';
import { checkAnalyticsAuthz } from './authz';
import { EXCLUDED_SALES_ORDER_STATUSES } from './status';
import type { DashboardResponse, DashboardTopParty } from './types';

const EXCLUDED_PRODUCTION_ORDER_STATUSES = ['CANCELLED'];

// 취소·반려 수주 제외 규칙 대응표:
// 옛 Firestore 상태: 'CANCELLED', 'CANCELED', 'REJECTED' (EXCLUDED_SALES_STATUSES)
// 새 Postgres sales_order.status: 'DRAFT', 'APPROVED', 'PARTIALLY_FULFILLED', 'FULFILLED', 'CANCELLED'
// 대응: 'CANCELLED' -> 제외, 나머지 ('DRAFT', 'APPROVED', 'PARTIALLY_FULFILLED', 'FULFILLED') -> 포함
// 또한 cancelled_at IS NOT NULL 인 경우도 제외.

export async function getDashboardAnalytics(
  client: PoolClient,
  companyId: string,
  memberId: string,
  branchId?: string | null
): Promise<DashboardResponse> {
  const authz = await checkAnalyticsAuthz(client, companyId, memberId, branchId);
  const kst = parseKstMonth();

  // 1. 생산 지표 (0건일 때 pct 0)
  const prodRes = await client.query(
    `SELECT
       count(*) FILTER (WHERE status = 'IN_PROGRESS' AND cancelled_at IS NULL)::int AS in_progress,
       count(*) FILTER (WHERE NOT (status = ANY($2::text[])) AND cancelled_at IS NULL)::int AS total
     FROM app.production_order
     WHERE company_id = $1`,
    [companyId, EXCLUDED_PRODUCTION_ORDER_STATUSES]
  );
  const inProgress = prodRes.rows[0]?.in_progress ?? 0;
  const totalProd = prodRes.rows[0]?.total ?? 0;
  const prodPct = totalProd > 0 ? Math.round((inProgress / totalProd) * 100) : 0;

  // 2. 결재 대기 지표
  const appRes = await client.query(
    `SELECT count(*)::int AS pending
     FROM app.approval_instance
     WHERE company_id = $1
       AND cancelled_at IS NULL
       AND status = 'IN_PROGRESS'`,
    [companyId]
  );
  const pendingApprovals = appRes.rows[0]?.pending ?? 0;

  // 3. 신규 거래처 (이번 달 KST)
  const partyRes = await client.query(
    `SELECT count(*)::int AS new_this_month
     FROM app.party
     WHERE company_id = $1
       AND cancelled_at IS NULL
       AND created_at >= $2 AND created_at < $3`,
    [companyId, kst.startUtc, kst.endUtc]
  );
  const newPartiesThisMonth = partyRes.rows[0]?.new_this_month ?? 0;

  // 4. 수주 및 상위 거래처
  let salesData = undefined;
  let topParties: DashboardTopParty[] = [];
  if (authz.canSales) {
    const salesRes = await client.query(
      `SELECT
         coalesce(sum(total_amount_krw), 0)::text AS month_total,
         count(*)::int AS month_count
       FROM app.sales_order
       WHERE company_id = $1
         AND cancelled_at IS NULL
         AND NOT (status = ANY($4::text[]))
         AND created_at >= $2 AND created_at < $3`,
      [companyId, kst.startUtc, kst.endUtc, EXCLUDED_SALES_ORDER_STATUSES]
    );
    const count = salesRes.rows[0]?.month_count ?? 0;
    salesData = {
      month_total: salesRes.rows[0]?.month_total ?? '0',
      month_count: count,
      new_count: count,
    };

    const topRes = await client.query(
      `SELECT
         so.party_id,
         coalesce(p.legal_name, p.trade_name, '기타') AS party_name,
         sum(so.total_amount_krw)::text AS amount
       FROM app.sales_order so
       LEFT JOIN app.party p ON p.id = so.party_id
       WHERE so.company_id = $1
         AND so.cancelled_at IS NULL
         AND NOT (so.status = ANY($4::text[]))
         AND so.created_at >= $2 AND so.created_at < $3
       GROUP BY so.party_id, p.legal_name, p.trade_name
       ORDER BY sum(so.total_amount_krw) DESC
       LIMIT 5`,
      [companyId, kst.startUtc, kst.endUtc, EXCLUDED_SALES_ORDER_STATUSES]
    );
    topParties = topRes.rows.map((r) => ({
      party_id: r.party_id,
      party_name: r.party_name,
      amount: r.amount,
    }));
  }

  // 5. 지출 지표
  let expensesData = undefined;
  if (!authz.expensesHidden) {
    const expRes = await client.query(
      `SELECT
         coalesce(sum(el.amount_krw + el.tax_amount_krw), 0)::text AS month_total,
         count(distinct ec.id)::int AS month_count
       FROM app.expense_claim ec
       JOIN app.expense_line el ON el.expense_claim_id = ec.id
       WHERE ec.company_id = $1
         AND ec.cancelled_at IS NULL
         AND el.cancelled_at IS NULL
         AND ec.status NOT IN ('REJECTED', 'CANCELLED')
         AND ec.created_at >= $2 AND ec.created_at < $3`,
      [companyId, kst.startUtc, kst.endUtc]
    );
    expensesData = {
      month_total: expRes.rows[0]?.month_total ?? '0',
      month_count: expRes.rows[0]?.month_count ?? 0,
    };
  }

  return {
    ...(salesData ? { sales: salesData } : {}),
    top_parties: topParties,
    production: {
      in_progress: inProgress,
      total: totalProd,
      pct: prodPct,
    },
    approvals: {
      pending: pendingApprovals,
    },
    parties: {
      new_this_month: newPartiesThisMonth,
    },
    ...(expensesData ? { expenses: expensesData } : {}),
    ...(authz.salesHidden ? { sales_hidden: true } : {}),
    ...(authz.expensesHidden ? { expenses_hidden: true } : {}),
  };
}
