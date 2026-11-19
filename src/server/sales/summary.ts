import type { PoolClient } from 'pg';
import type { SalesSummaryQuery } from './types';

export async function getSalesSummary(
  client: PoolClient,
  companyId: string,
  query: SalesSummaryQuery
) {
  const branchFilter = query.branch_id ? `AND branch_id = $2` : '';
  const params: unknown[] = [companyId];
  if (query.branch_id) params.push(query.branch_id);

  // 1. 파이프라인 집계 (OPEN 상태인 기회의 예상 금액 합계)
  const oppRes = await client.query(
    `SELECT COALESCE(SUM(expected_amount_krw), 0)::bigint AS pipeline_krw, COUNT(*)::int AS count
     FROM app.crm_opportunity
     WHERE company_id = $1 AND status = 'OPEN' AND cancelled_at IS NULL ${branchFilter}`,
    params
  );

  // 2. 수주 확정 금액 집계
  const orderRes = await client.query(
    `SELECT COALESCE(SUM(total_amount_krw), 0)::bigint AS orders_krw, COUNT(*)::int AS count
     FROM app.sales_order
     WHERE company_id = $1 AND status IN ('APPROVED', 'PARTIALLY_FULFILLED', 'FULFILLED') AND cancelled_at IS NULL ${branchFilter}`,
    params
  );

  // 3. 반품 금액 집계 (관련 수주행의 금액 기준 합계)
  const returnRes = await client.query(
    `SELECT COALESCE(SUM(srl.quantity * sol.unit_price), 0)::bigint AS returns_krw, COUNT(DISTINCT sr.id)::int AS count
     FROM app.sales_return sr
     JOIN app.sales_return_line srl ON srl.sales_return_id = sr.id
     JOIN app.sales_order_line sol ON sol.id = srl.sales_order_line_id
     WHERE sr.company_id = $1 AND sr.status IN ('APPROVED', 'RECEIVED', 'REFUNDED', 'CLOSED') AND sr.cancelled_at IS NULL AND srl.cancelled_at IS NULL ${branchFilter ? `AND sr.branch_id = $2` : ''}`,
    params
  );

  const pipeline = BigInt(oppRes.rows[0]?.pipeline_krw || 0);
  const orders = BigInt(orderRes.rows[0]?.orders_krw || 0);
  const returns = BigInt(returnRes.rows[0]?.returns_krw || 0);
  const netSales = orders >= returns ? orders - returns : BigInt(0);

  // 4. 영업 목표 달성률 (당해연도)
  const targetRes = await client.query(
    `SELECT COALESCE(SUM(target_amount_krw), 0)::bigint AS target_krw,
            COALESCE(SUM(achieved_amount_krw), 0)::bigint AS achieved_krw
     FROM app.sales_target
     WHERE company_id = $1 AND status = 'ACTIVE' AND cancelled_at IS NULL ${branchFilter}`,
    params
  );
  const target = BigInt(targetRes.rows[0]?.target_krw || 0);
  const achieved = BigInt(targetRes.rows[0]?.achieved_krw || 0);
  const achievementRate = target > BigInt(0) ? Number((achieved * BigInt(10000)) / target) / 100 : null;

  return {
    pipeline_krw: pipeline.toString(),
    orders_krw: orders.toString(),
    returns_krw: returns.toString(),
    net_sales_krw: netSales.toString(),
    counts: {
      opportunities: oppRes.rows[0]?.count || 0,
      orders: orderRes.rows[0]?.count || 0,
      returns: returnRes.rows[0]?.count || 0,
    },
    target: {
      target_krw: target.toString(),
      achieved_krw: achieved.toString(),
      achievement_rate_percent: achievementRate,
    },
  };
}
