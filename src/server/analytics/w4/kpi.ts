import type { PoolClient } from 'pg';
import { checkAnalyticsAuthz } from '../authz';
import { parseKstMonth } from '../kstDate';
import { EXCLUDED_SALES_ORDER_STATUSES } from '../status';

export interface ExtendedKpiResponse {
  period: string;
  start_date: string;
  end_date: string;
  sales?: {
    total_amount: string;
    order_count: number;
    avg_order_value: string;
  };
  production: {
    in_progress: number;
    total: number;
    completion_rate_pct: number;
  };
  approvals: {
    pending_count: number;
  };
  parties: {
    new_parties_count: number;
  };
  expenses?: {
    total_amount: string;
    claim_count: number;
  };
  sales_hidden?: boolean;
  expenses_hidden?: boolean;
}

export async function getExtendedKpis(
  client: PoolClient,
  companyId: string,
  memberId: string,
  userBranchId: string | null | undefined,
  params?: {
    period?: 'today' | 'this_month' | 'this_quarter' | 'this_year';
    start_date?: string;
    end_date?: string;
    branch_id?: string;
  }
): Promise<ExtendedKpiResponse> {
  const authz = await checkAnalyticsAuthz(client, companyId, memberId, userBranchId);
  const effectiveBranchId = authz.isBranchUser ? userBranchId : params?.branch_id || null;

  const kst = parseKstMonth();
  let startUtc = kst.startUtc;
  let endUtc = kst.endUtc;
  let periodLabel: string = params?.period || 'this_month';

  if (params?.start_date && params?.end_date) {
    startUtc = new Date(`${params.start_date}T00:00:00+09:00`);
    endUtc = new Date(`${params.end_date}T23:59:59.999+09:00`);
    periodLabel = 'custom';
  } else if (params?.period === 'today') {
    const todayStr = `${kst.yearMonth}-${String(kst.currentDay).padStart(2, '0')}`;
    startUtc = new Date(`${todayStr}T00:00:00+09:00`);
    endUtc = new Date(`${todayStr}T23:59:59.999+09:00`);
  }

  // 1. Production KPIs
  const prodRes = await client.query(
    `SELECT
       count(*) FILTER (WHERE status = 'IN_PROGRESS' AND cancelled_at IS NULL)::int AS in_prog,
       count(*) FILTER (WHERE status <> 'CANCELLED' AND cancelled_at IS NULL)::int AS tot
     FROM app.production_order
     WHERE company_id = $1
       AND ($2::uuid IS NULL OR branch_id = $2::uuid)
       AND created_at >= $3 AND created_at < $4`,
    [companyId, effectiveBranchId, startUtc, endUtc]
  );
  const inProg = prodRes.rows[0]?.in_prog ?? 0;
  const totProd = prodRes.rows[0]?.tot ?? 0;
  const compPct = totProd > 0 ? Math.round((inProg / totProd) * 100) : 0;

  // 2. Approvals
  const appRes = await client.query(
    `SELECT count(*)::int AS pending
     FROM app.approval_instance
     WHERE company_id = $1
       AND cancelled_at IS NULL
       AND status = 'IN_PROGRESS'`,
    [companyId]
  );
  const pendingApprovals = appRes.rows[0]?.pending ?? 0;

  // 3. New Parties
  const partyRes = await client.query(
    `SELECT count(*)::int AS count
     FROM app.party
     WHERE company_id = $1
       AND ($2::uuid IS NULL OR branch_id = $2::uuid)
       AND cancelled_at IS NULL
       AND created_at >= $3 AND created_at < $4`,
    [companyId, effectiveBranchId, startUtc, endUtc]
  );
  const newParties = partyRes.rows[0]?.count ?? 0;

  // 4. Sales
  let salesData = undefined;
  if (authz.canSales) {
    const salesRes = await client.query(
      `SELECT
         coalesce(sum(total_amount_krw), 0)::text AS total,
         count(*)::int AS count,
         round(coalesce(avg(total_amount_krw), 0))::text AS avg_val
       FROM app.sales_order
       WHERE company_id = $1
         AND ($2::uuid IS NULL OR branch_id = $2::uuid)
         AND cancelled_at IS NULL
         AND NOT (status = ANY($3::text[]))
         AND created_at >= $4 AND created_at < $5`,
      [companyId, effectiveBranchId, EXCLUDED_SALES_ORDER_STATUSES, startUtc, endUtc]
    );
    salesData = {
      total_amount: salesRes.rows[0]?.total ?? '0',
      order_count: salesRes.rows[0]?.count ?? 0,
      avg_order_value: salesRes.rows[0]?.avg_val ?? '0',
    };
  }

  // 5. Expenses
  let expData = undefined;
  if (!authz.expensesHidden) {
    const expRes = await client.query(
      `SELECT
         coalesce(sum(el.amount_krw + el.tax_amount_krw), 0)::text AS total,
         count(distinct ec.id)::int AS count
       FROM app.expense_claim ec
       JOIN app.expense_line el ON el.expense_claim_id = ec.id
       WHERE ec.company_id = $1
         AND ($2::uuid IS NULL OR ec.branch_id = $2::uuid)
         AND ec.cancelled_at IS NULL
         AND el.cancelled_at IS NULL
         AND ec.status NOT IN ('REJECTED', 'CANCELLED')
         AND ec.created_at >= $3 AND ec.created_at < $4`,
      [companyId, effectiveBranchId, startUtc, endUtc]
    );
    expData = {
      total_amount: expRes.rows[0]?.total ?? '0',
      claim_count: expRes.rows[0]?.count ?? 0,
    };
  }

  return {
    period: periodLabel,
    start_date: startUtc.toISOString(),
    end_date: endUtc.toISOString(),
    ...(salesData ? { sales: salesData } : {}),
    production: {
      in_progress: inProg,
      total: totProd,
      completion_rate_pct: compPct,
    },
    approvals: {
      pending_count: pendingApprovals,
    },
    parties: {
      new_parties_count: newParties,
    },
    ...(expData ? { expenses: expData } : {}),
    ...(authz.salesHidden ? { sales_hidden: true } : {}),
    ...(authz.expensesHidden ? { expenses_hidden: true } : {}),
  };
}
