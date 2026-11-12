import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';
import { checkAnalyticsAuthz } from '../authz';
import { EXCLUDED_SALES_ORDER_STATUSES } from '../status';
import type { BiDimension, BiMetric } from './schemas';

export interface BiPivotRow {
  dimension_value: string;
  label: string;
  metric_value: string;
  count: number;
}

export interface BiResponse {
  dimension: BiDimension;
  metric: BiMetric;
  rows: BiPivotRow[];
  total_count: number;
}

export async function getBiAnalytics(
  client: PoolClient,
  companyId: string,
  memberId: string,
  userBranchId: string | null | undefined,
  params: {
    dimension: BiDimension;
    metric: BiMetric;
    start_date?: string;
    end_date?: string;
    branch_id?: string;
    limit?: number;
    offset?: number;
    sort_order?: 'asc' | 'desc';
  }
): Promise<BiResponse> {
  const authz = await checkAnalyticsAuthz(client, companyId, memberId, userBranchId);

  if (params.metric === 'expense_amount' && authz.expensesHidden) {
    throw new HttpError(403, 'FORBIDDEN', '지출 지표에 대한 조회 권한이 없습니다');
  }
  if (['sales_amount', 'order_count', 'avg_order_value'].includes(params.metric) && authz.salesHidden) {
    throw new HttpError(403, 'FORBIDDEN', '영업 지표에 대한 조회 권한이 없습니다');
  }

  const effectiveBranchId = authz.isBranchUser ? userBranchId : params.branch_id || null;

  if (params.metric === 'expense_amount') {
    return queryExpenseBi(client, companyId, effectiveBranchId, params);
  } else if (params.metric === 'production_count') {
    return queryProductionBi(client, companyId, effectiveBranchId, params);
  } else {
    return querySalesBi(client, companyId, effectiveBranchId, params);
  }
}

async function querySalesBi(
  client: PoolClient,
  companyId: string,
  branchId: string | null | undefined,
  p: { dimension: BiDimension; metric: BiMetric; start_date?: string; end_date?: string; limit?: number; offset?: number; sort_order?: 'asc' | 'desc' }
): Promise<BiResponse> {
  let dimExpr = "to_char(so.created_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD')";
  let labelExpr = dimExpr;
  let joins = '';

  if (p.dimension === 'month') {
    dimExpr = labelExpr = "to_char(so.created_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM')";
  } else if (p.dimension === 'status') {
    dimExpr = labelExpr = 'so.status';
  } else if (p.dimension === 'party') {
    joins = 'LEFT JOIN app.party p ON p.id = so.party_id';
    dimExpr = "coalesce(so.party_id::text, 'unknown')";
    labelExpr = "coalesce(p.legal_name, p.trade_name, '미등록 거래처')";
  } else if (p.dimension === 'branch') {
    joins = 'LEFT JOIN app.branch b ON b.id = so.branch_id';
    dimExpr = "coalesce(so.branch_id::text, 'hq')";
    labelExpr = "coalesce(b.name, '본사')";
  } else if (p.dimension === 'item') {
    joins = 'JOIN app.sales_order_line sol ON sol.sales_order_id = so.id LEFT JOIN app.item i ON i.id = sol.item_id';
    dimExpr = "coalesce(sol.item_id::text, 'unknown')";
    labelExpr = "coalesce(i.name, i.sku, '미등록 품목')";
  }

  let metricExpr = 'coalesce(sum(so.total_amount_krw), 0)::text';
  if (p.metric === 'order_count') metricExpr = 'count(distinct so.id)::text';
  if (p.metric === 'avg_order_value') metricExpr = 'round(coalesce(avg(so.total_amount_krw), 0))::text';

  const whereParts = ['so.company_id = $1', 'so.cancelled_at IS NULL', 'NOT (so.status = ANY($2::text[]))'];
  const qParams: any[] = [companyId, EXCLUDED_SALES_ORDER_STATUSES];
  let pIdx = 3;

  if (branchId) { whereParts.push(`so.branch_id = $${pIdx}`); qParams.push(branchId); pIdx++; }
  if (p.start_date) { whereParts.push(`so.created_at >= ($${pIdx}::date::timestamp AT TIME ZONE 'Asia/Seoul')`); qParams.push(p.start_date); pIdx++; }
  if (p.end_date) { whereParts.push(`so.created_at < (($${pIdx}::date + 1)::timestamp AT TIME ZONE 'Asia/Seoul')`); qParams.push(p.end_date); pIdx++; }

  const limit = Math.min(p.limit ?? 50, 1000);
  const offset = p.offset ?? 0;
  const sortDir = p.sort_order === 'asc' ? 'ASC' : 'DESC';

  const sql = `
    SELECT ${dimExpr} AS dimension_value, ${labelExpr} AS label, ${metricExpr} AS metric_value, count(distinct so.id)::int AS count
    FROM app.sales_order so ${joins}
    WHERE ${whereParts.join(' AND ')}
    GROUP BY ${dimExpr}, ${labelExpr}
    ORDER BY metric_value ${sortDir}
    LIMIT ${limit} OFFSET ${offset}`;

  const res = await client.query(sql, qParams);
  return {
    dimension: p.dimension,
    metric: p.metric,
    rows: res.rows.map((r) => ({ dimension_value: String(r.dimension_value), label: String(r.label), metric_value: String(r.metric_value), count: Number(r.count) })),
    total_count: res.rowCount ?? 0,
  };
}

async function queryProductionBi(
  client: PoolClient,
  companyId: string,
  branchId: string | null | undefined,
  p: { dimension: BiDimension; metric: BiMetric; start_date?: string; end_date?: string; limit?: number; offset?: number }
): Promise<BiResponse> {
  const dimExpr = p.dimension === 'status' ? 'po.status' : "to_char(po.created_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD')";
  const whereParts = ['po.company_id = $1', 'po.cancelled_at IS NULL', "po.status <> 'CANCELLED'"];
  const qParams: any[] = [companyId];
  if (branchId) { whereParts.push('po.branch_id = $2'); qParams.push(branchId); }

  const limit = Math.min(p.limit ?? 50, 1000);
  const offset = p.offset ?? 0;
  const sql = `
    SELECT ${dimExpr} AS dimension_value, ${dimExpr} AS label, count(*)::text AS metric_value, count(*)::int AS count
    FROM app.production_order po
    WHERE ${whereParts.join(' AND ')}
    GROUP BY ${dimExpr} LIMIT ${limit} OFFSET ${offset}`;

  const res = await client.query(sql, qParams);
  return {
    dimension: p.dimension,
    metric: p.metric,
    rows: res.rows.map((r) => ({ dimension_value: String(r.dimension_value), label: String(r.label), metric_value: String(r.metric_value), count: Number(r.count) })),
    total_count: res.rowCount ?? 0,
  };
}

async function queryExpenseBi(
  client: PoolClient,
  companyId: string,
  branchId: string | null | undefined,
  p: { dimension: BiDimension; metric: BiMetric; start_date?: string; end_date?: string; limit?: number; offset?: number }
): Promise<BiResponse> {
  const dimExpr = "to_char(ec.created_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD')";
  const whereParts = ['ec.company_id = $1', 'ec.cancelled_at IS NULL', 'el.cancelled_at IS NULL', "ec.status NOT IN ('REJECTED', 'CANCELLED')"];
  const qParams: any[] = [companyId];
  if (branchId) { whereParts.push('ec.branch_id = $2'); qParams.push(branchId); }

  const limit = Math.min(p.limit ?? 50, 1000);
  const offset = p.offset ?? 0;
  const sql = `
    SELECT ${dimExpr} AS dimension_value, ${dimExpr} AS label,
           coalesce(sum(el.amount_krw + el.tax_amount_krw), 0)::text AS metric_value,
           count(distinct ec.id)::int AS count
    FROM app.expense_claim ec JOIN app.expense_line el ON el.expense_claim_id = ec.id
    WHERE ${whereParts.join(' AND ')}
    GROUP BY ${dimExpr} LIMIT ${limit} OFFSET ${offset}`;

  const res = await client.query(sql, qParams);
  return {
    dimension: p.dimension,
    metric: p.metric,
    rows: res.rows.map((r) => ({ dimension_value: String(r.dimension_value), label: String(r.label), metric_value: String(r.metric_value), count: Number(r.count) })),
    total_count: res.rowCount ?? 0,
  };
}
