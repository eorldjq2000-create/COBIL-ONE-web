import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';
import { loadSupplies } from './loadSupplies';
import { validateDate } from './calcDates';
import { quantity } from './calcNumeric';
import { planGraph } from './calcBom';
import type { MrpInput } from './types';

// SHARE locks cover inserts as well as updates: a READ COMMITTED run must not mix
// snapshots. NOWAIT makes contention a retriable conflict instead of a deadlock.
export async function lockInputs(client: PoolClient) {
  await client.query(`LOCK TABLE app.mps_plan,app.mps_item,app.item,app.bom,
    app.bom_component,app.stock_balance,app.stock_location,app.purchase_order,
    app.purchase_order_line,app.goods_receipt,app.goods_receipt_line,
    app.production_order,app.production_output,app.stock_movement IN SHARE MODE NOWAIT`);
}

export async function loadInput(client: PoolClient, company: string, branch: string | null,
  planId: string) {
  const plan = (await client.query(
    `SELECT id,branch_id,version_no,horizon_start::text,horizon_end::text,status
     FROM app.mps_plan WHERE company_id=$1 AND id=$2
       AND branch_id IS NOT DISTINCT FROM $3::uuid AND cancelled_at IS NULL FOR UPDATE`,
    [company, planId, branch])).rows[0];
  if (!plan) throw new HttpError(404, 'PLAN_NOT_FOUND', '확정 생산계획을 찾을 수 없습니다');
  if (!['FROZEN', 'RELEASED'].includes(plan.status)) {
    throw new HttpError(409, 'PLAN_NOT_CONFIRMED', '확정된 생산계획만 계산할 수 있습니다');
  }
  validateDate(plan.horizon_start);
  validateDate(plan.horizon_end);
  if (plan.horizon_end < plan.horizon_start) {
    throw new HttpError(409, 'INVALID_HORIZON', '계획 기간을 확인해 주세요');
  }
  const clock = (await client.query(
    `WITH cutoff AS MATERIALIZED (SELECT clock_timestamp() AS basis_at)
     SELECT basis_at,(basis_at AT TIME ZONE 'Asia/Seoul')::date::text AS as_of_date
     FROM cutoff`)).rows[0];
  const demand = (await client.query(
    `SELECT id,branch_id,item_id,bucket_date::text,planned_quantity::text FROM app.mps_item
     WHERE company_id=$1 AND mps_plan_id=$2 AND cancelled_at IS NULL ORDER BY id FOR UPDATE`,
    [company, planId])).rows;
  if (demand.some((d) => d.branch_id !== branch || d.bucket_date < plan.horizon_start ||
    d.bucket_date > plan.horizon_end)) {
    throw new HttpError(409, 'INVALID_DEMAND', '계획 수요의 지점과 기간을 확인해 주세요');
  }
  const params = [company, branch];
  const items = (await client.query(
    `SELECT id,safety_stock::text,lead_time_days,min_order_quantity::text,
       order_multiple::text,mrp_unit_cost_krw::text FROM app.item
     WHERE company_id=$1 AND (branch_id IS NULL OR branch_id=$2::uuid)
       AND cancelled_at IS NULL AND status='ACTIVE' ORDER BY id FOR UPDATE`, params)).rows;
  const boms = (await client.query(
    `SELECT id,item_id,revision,valid_from::text,valid_to::text,yield_rate::text FROM app.bom
     WHERE company_id=$1 AND (branch_id IS NULL OR branch_id=$2::uuid)
       AND cancelled_at IS NULL AND status='APPROVED' ORDER BY id FOR UPDATE`, params)).rows;
  const components = (await client.query(
    `SELECT id,bom_id,component_item_id,quantity::text,scrap_rate::text FROM app.bom_component
     WHERE company_id=$1 AND (branch_id IS NULL OR branch_id=$2::uuid)
       AND cancelled_at IS NULL ORDER BY id FOR UPDATE`, params)).rows;
  const stock = (await client.query(
    `SELECT b.id,b.item_id,b.location_id,b.lot_id,b.serial_id,b.on_hand::text,
       b.reserved::text,b.hold::text,(b.on_hand-b.reserved-b.hold)::text AS available
     FROM app.stock_balance b JOIN app.stock_location l
       ON l.company_id=b.company_id AND l.id=b.location_id
     WHERE b.company_id=$1 AND b.branch_id IS NOT DISTINCT FROM $2::uuid
       AND (l.branch_id IS NULL OR l.branch_id=$2::uuid) AND b.cancelled_at IS NULL
       AND l.cancelled_at IS NULL AND l.location_type='INTERNAL'
     ORDER BY b.id FOR UPDATE OF b,l`, params)).rows;
  const calculation: MrpInput = {
    asOfDate: clock.as_of_date,
    items: items.map((i) => ({ id: i.id, safetyStock: i.safety_stock,
      leadTimeDays: i.lead_time_days, minOrderQuantity: i.min_order_quantity,
      orderMultiple: i.order_multiple, unitCostKrw: i.mrp_unit_cost_krw })),
    boms: boms.map((b) => ({ id: b.id, itemId: b.item_id, revision: b.revision,
      validFrom: b.valid_from, validTo: b.valid_to, yieldRate: b.yield_rate,
      components: components.filter((c) => c.bom_id === b.id).map((c) => ({
        itemId: c.component_item_id, quantity: c.quantity, scrapRate: c.scrap_rate })) })),
    demands: demand.map((d) => ({ itemId: d.item_id, quantity: d.planned_quantity, date: d.bucket_date })),
    stock: stock.map((s) => ({ itemId: s.item_id, quantity: s.available })),
    supplies: [],
  };
  const roots = calculation.demands.filter((d) => quantity(d.quantity) > BigInt(0)).map((d) => d.itemId);
  const graph = planGraph(calculation, roots);
  const relevant = new Set(graph.order);
  calculation.stock = calculation.stock.filter((s) => relevant.has(s.itemId));
  calculation.items = calculation.items.filter((i) => relevant.has(i.id));
  calculation.boms = [...graph.boms.values()];
  const incoming = await loadSupplies(client, company, branch, graph.order);
  calculation.supplies = incoming.supplies;
  return { plan, calculation, basisAt: clock.basis_at,
    source: { plan, demand, items, boms, components, stock, ...incoming.source } };
}
