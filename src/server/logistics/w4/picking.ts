import type { RouteContext } from '@/server/http/types';
import { HttpError } from '@/server/http/errors';
import { todayKst } from '@/server/time/kstDate';
import { requireLink } from '@/server/modules/hasModules';
import { pickingSchema, requireSingleQuery } from './schema';
import { readOrder, requireLocation, requireRowPermission } from './reservation';
import { overviewSchema } from './schema';

export async function pickingPreview(ctx: RouteContext) {
  const input = pickingSchema.parse(ctx.input);
  requireSingleQuery(ctx.req);
  await requireLink(ctx.client, ctx.companyId, 'L1');
  const order = await readOrder(ctx, input.sales_order_id);
  await requireLocation(ctx, input.from_location_id, order.branch_id, 'read');
  const lines = await ctx.client.query(
    `SELECT l.id AS sales_order_line_id,l.item_id,l.quantity,
       (i.status='ACTIVE' AND i.cancelled_at IS NULL) AS item_available,
       (l.quantity-COALESCE((SELECT sum(sl.quantity) FROM app.shipment_line sl
         JOIN app.shipment s ON s.company_id=sl.company_id AND s.id=sl.shipment_id
         WHERE sl.company_id=l.company_id AND sl.sales_order_line_id=l.id AND sl.cancelled_at IS NULL
           AND s.cancelled_at IS NULL AND s.status<>'CANCELLED'),0))::text AS remaining_quantity
     FROM app.sales_order_line l LEFT JOIN app.item i ON i.company_id=l.company_id AND i.id=l.item_id
     WHERE l.company_id=$1 AND l.sales_order_id=$2 AND l.cancelled_at IS NULL
     ORDER BY l.line_no,l.id`,
    [ctx.companyId, order.id]);
  if (!lines.rows.length) throw new HttpError(409, 'INVALID_STATE', '주문 라인이 없습니다');
  if (lines.rows.some(line => !line.item_available)) {
    throw new HttpError(409, 'INVALID_REFERENCE', '자원을 찾을 수 없습니다');
  }
  const lots = await ctx.client.query(
    `SELECT b.item_id,b.lot_id,b.serial_id,(b.on_hand-b.reserved-b.hold)::text AS available_quantity
     FROM app.stock_balance b LEFT JOIN app.inventory_lot lot
       ON lot.company_id=b.company_id AND lot.id=b.lot_id
     LEFT JOIN app.inventory_serial serial ON serial.company_id=b.company_id AND serial.id=b.serial_id
     WHERE b.company_id=$1 AND b.location_id=$2 AND b.item_id=ANY($3::uuid[])
       AND b.cancelled_at IS NULL AND b.on_hand>b.reserved+b.hold
       AND (b.lot_id IS NULL OR (lot.item_id=b.item_id AND lot.cancelled_at IS NULL AND lot.status='AVAILABLE'
         AND (lot.manufactured_on IS NULL OR lot.manufactured_on<=$4::date)
         AND (lot.expires_on IS NULL OR lot.expires_on>=$4::date)))
       AND (b.serial_id IS NULL OR (serial.item_id=b.item_id AND serial.cancelled_at IS NULL
         AND serial.status='AVAILABLE' AND serial.lot_id IS NOT DISTINCT FROM b.lot_id))
     ORDER BY b.item_id,lot.expires_on NULLS LAST,b.lot_id NULLS FIRST,b.serial_id NULLS FIRST`,
    [ctx.companyId, input.from_location_id, lines.rows.map(line => line.item_id), todayKst()]);
  return { sales_order_id: order.id, from_location_id: input.from_location_id,
    rows: lines.rows.map(({ sales_order_line_id, item_id, quantity, remaining_quantity }) => ({
      sales_order_line_id, item_id, quantity, remaining_quantity, available_lots: lots.rows
      .filter(lot => lot.item_id === item_id)
      .map(({ lot_id, serial_id, available_quantity }) => ({ lot_id, serial_id, available_quantity })) })) };
}

export async function logisticsOverview(ctx: RouteContext) {
  const input = overviewSchema.parse(ctx.input);
  requireSingleQuery(ctx.req);
  await requireRowPermission(ctx, ctx.branchId ?? null, 'freight_cost', 'read');
  await requireRowPermission(ctx, ctx.branchId ?? null, 'parcel_issue', 'read');
  const result = await ctx.client.query(`WITH selected AS (
    SELECT id,status FROM app.shipment WHERE company_id=$1 AND cancelled_at IS NULL
      AND ($2::uuid IS NULL OR branch_id=$2)
      AND created_at>=($3::date::timestamp AT TIME ZONE 'Asia/Seoul')
      AND created_at<(($4::date+1)::timestamp AT TIME ZONE 'Asia/Seoul')
  ) SELECT
    (SELECT count(*)::text FROM selected WHERE status IN ('PLANNED','INSTRUCTED','PICKED')) AS unshipped,
    (SELECT count(*)::text FROM selected WHERE status='SHIPPED') AS shipping,
    (SELECT count(*)::text FROM selected WHERE status='DELIVERED') AS delivered,
    (SELECT count(*)::text FROM app.parcel_issue p JOIN selected s ON s.id=p.shipment_id
      WHERE p.company_id=$1 AND p.cancelled_at IS NULL AND p.status IN ('OPEN','RETRYING','FAILED')
        AND ($2::uuid IS NULL OR p.branch_id=$2)) AS parcel_failures,
    (SELECT COALESCE(sum(f.amount_krw),0)::text FROM app.freight_cost f JOIN selected s ON s.id=f.shipment_id
      WHERE f.company_id=$1 AND f.cancelled_at IS NULL AND f.status IN ('CONFIRMED','ADJUSTED')
        AND ($2::uuid IS NULL OR f.branch_id=$2)) AS freight_amount_krw`,
  [ctx.companyId, ctx.branchId, input.starts_on, input.ends_on]);
  const tracking = await ctx.client.query(`SELECT id,document_no,status,shipped_at,delivered_at FROM app.shipment
    WHERE company_id=$1 AND cancelled_at IS NULL AND ($2::uuid IS NULL OR branch_id=$2)
      AND created_at>=($3::date::timestamp AT TIME ZONE 'Asia/Seoul')
      AND created_at<(($4::date+1)::timestamp AT TIME ZONE 'Asia/Seoul')
    ORDER BY created_at DESC,id DESC LIMIT 201`, [ctx.companyId, ctx.branchId, input.starts_on, input.ends_on]);
  return { starts_on: input.starts_on, ends_on: input.ends_on, branch_id: ctx.branchId ?? null,
    kpi: result.rows[0], rows: tracking.rows.slice(0, 200), has_more: tracking.rows.length > 200 };
}
