import crypto from 'node:crypto';
import Big from 'big.js';
import type { RouteContext } from '@/server/http/types';
import { HttpError } from '@/server/http/errors';
import { nextDocumentNo } from '@/server/db/documentNo';
import { createSalesJournalEntry } from '@/server/finance/createSalesJournalEntry';
import { todayKst } from '@/server/time/kstDate';
import { isLinkEnabled, requireLink } from '@/server/modules/hasModules';
import { dependencyBlocked, requirePathId, type CreateShipmentInput } from './schema';
import {
  createPartialShipment,
  readOrder,
  readShipment,
  requireLocation,
  requireVersion,
  validateItems,
  validatePartyAndCarrier,
} from './reservation';

type OrderLine = {
  id: string; item_id: string; quantity: string; unit_price: string;
  supply_amount_krw: string; tax_amount_krw: string;
};

export async function createShipment(ctx: RouteContext<CreateShipmentInput>) {
  const { client, companyId, memberId, input } = ctx;
  await requireLink(client, companyId, 'L1');
  const order = await readOrder(ctx, input.sales_order_id, true);
  await requireLocation(ctx, input.from_location_id, order.branch_id);
  if (input.lines) return createPartialShipment(ctx, order, input.lines);
  const previous = await client.query(`SELECT id FROM app.shipment
    WHERE company_id=$1 AND sales_order_id=$2 AND cancelled_at IS NULL AND status<>'CANCELLED'
    UNION ALL SELECT id FROM app.sales_fulfillment_link
    WHERE company_id=$1 AND cancelled_at IS NULL AND sales_order_line_id IN
      (SELECT id FROM app.sales_order_line WHERE company_id=$1 AND sales_order_id=$2) LIMIT 1`,
  [companyId, order.id]);
  if (previous.rows.length || order.status !== 'APPROVED') {
    throw new HttpError(409, 'PARTIAL_SHIPMENT_REQUIRES_LINES', '부분 출하에는 명시적인 출하행이 필요합니다');
  }
  const lines = await client.query<OrderLine>(`SELECT id,item_id,quantity,unit_price,supply_amount_krw,tax_amount_krw
    FROM app.sales_order_line WHERE company_id=$1 AND sales_order_id=$2 AND cancelled_at IS NULL
    ORDER BY item_id,id FOR UPDATE`, [companyId, order.id]);
  if (!lines.rows.length) throw new HttpError(400, 'BAD_REQUEST', '주문 라인이 없습니다');
  const items = [...new Set(lines.rows.map(line => line.item_id))];
  await validateItems(client, companyId, items);
  await validatePartyAndCarrier(client, companyId, order.party_id, input.carrier_id, order.branch_id ?? ctx.branchId ?? null);
  // 기존 입고 API와 동일하게 MOV 번호를 잔액보다 먼저 잠가 교착을 피한다.
  const shipmentId = crypto.randomUUID();
  const today = todayKst();
  const documentNo = await nextDocumentNo(client, 'SHP', null, today);
  const movementNos = new Map<string, string>();
  for (const line of lines.rows) movementNos.set(line.id, await nextDocumentNo(client, 'MOV', null, today));
  const balances = await client.query<{ item_id: string; available: string }>(
    `SELECT item_id,(on_hand-reserved-hold)::text AS available FROM app.stock_balance
     WHERE company_id=$1 AND location_id=$2 AND item_id=ANY($3::uuid[])
       AND lot_id IS NULL AND serial_id IS NULL AND cancelled_at IS NULL ORDER BY item_id FOR UPDATE`,
    [companyId, input.from_location_id, items]);
  const available = new Map(balances.rows.map(row => [row.item_id, new Big(row.available)]));
  for (const line of lines.rows) {
    const remaining = (available.get(line.item_id) ?? new Big(0)).minus(line.quantity);
    if (remaining.lt(0)) throw new HttpError(409, 'INSUFFICIENT_STOCK', '재고 부족 또는 비즈니스 제약조건 위반입니다');
    available.set(line.item_id, remaining);
  }
  const supply = lines.rows.reduce((sum, line) => sum + BigInt(line.supply_amount_krw), BigInt(0));
  const tax = lines.rows.reduce((sum, line) => sum + BigInt(line.tax_amount_krw), BigInt(0));
  if (supply !== BigInt(order.supply_amount_krw) || tax !== BigInt(order.tax_amount_krw)
    || supply + tax !== BigInt(order.total_amount_krw)) {
    throw new HttpError(409, 'ORDER_AMOUNT_MISMATCH', '주문 금액이 일치하지 않습니다');
  }
  if ([supply, tax, supply + tax].some(amount => amount > BigInt(Number.MAX_SAFE_INTEGER))) {
    return dependencyBlocked('LOGISTICS_FINANCE_DECIMAL_CONTRACT_REQUIRED');
  }
  const branch = order.branch_id ?? ctx.branchId ?? null;
  await client.query(`INSERT INTO app.shipment
    (id,company_id,branch_id,document_no,carrier_id,sales_order_id,tracking_no,status,created_by,updated_by)
    VALUES ($1,$2,$3,$4,$5,$6,$7,'PLANNED',$8,$8)`,
  [shipmentId, companyId, branch, documentNo, input.carrier_id ?? null, order.id, input.tracking_no ?? null, memberId]);
  for (const line of lines.rows) {
    await client.query(`INSERT INTO app.shipment_line
      (id,company_id,branch_id,shipment_id,sales_order_line_id,item_id,quantity,created_by,updated_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8)`,
    [crypto.randomUUID(), companyId, branch, shipmentId, line.id, line.item_id, line.quantity, memberId]);
    const movementNo = movementNos.get(line.id);
    await client.query(`INSERT INTO app.stock_movement
      (id,company_id,branch_id,movement_no,item_id,from_location_id,quantity,unit_price,amount_krw,
       movement_date,movement_type,source_type,source_id,status,idempotency_key,created_by,updated_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'ISSUE','SHIPMENT',$11,'POSTED',$12,$13,$13)`,
    [crypto.randomUUID(), companyId, branch, movementNo, line.item_id, input.from_location_id,
      line.quantity, line.unit_price, line.supply_amount_krw, today, shipmentId, `${shipmentId}:sm:${line.id}`, memberId]);
  }
  const journal = await isLinkEnabled(client, companyId, 'L2') ? await createSalesJournalEntry({ client, companyId, branchId: branch, user_id: ctx.user_id,
    shipmentId, shipmentDocNo: documentNo, partyId: order.party_id,
    supplyAmount: Number(supply), taxAmount: Number(tax), totalAmount: Number(supply + tax),
    idempotencyKey: ctx.idempotencyKey }) : null;
  await client.query(`UPDATE app.shipment SET status='SHIPPED',shipped_at=clock_timestamp(),
    updated_at=clock_timestamp(),updated_by=$3,row_version=row_version+1 WHERE company_id=$1 AND id=$2`,
  [companyId, shipmentId, memberId]);
  await client.query(`UPDATE app.sales_order SET status='FULFILLED',updated_at=clock_timestamp(),
    updated_by=$3,row_version=row_version+1 WHERE company_id=$1 AND id=$2`, [companyId, order.id, memberId]);
  return { shipment: { id: shipmentId, document_no: documentNo, sales_order_id: order.id, status: 'SHIPPED' },
    journal_entry: journal, ...(journal ? {} : { skippedLinks: ['L2'] }) };
}

export async function shipmentAction(ctx: RouteContext, action: 'instruct' | 'confirm' | 'cancel') {
  const perm = action === 'cancel' ? 'cancel' : action === 'confirm' ? 'approve' : 'update';
  const shipment = await readShipment(ctx, requirePathId(ctx.params.id), perm, true);
  requireVersion(shipment.row_version, ctx.input.row_version);
  const allowed = action === 'instruct' ? ['PLANNED'] : action === 'confirm' ? ['INSTRUCTED', 'PICKED']
    : ['PLANNED', 'INSTRUCTED', 'PICKED'];
  if (!allowed.includes(shipment.status)) {
    throw new HttpError(409, 'INVALID_STATE', '출하 상태가 일치하지 않습니다');
  }
  const nextVer = String(Number(shipment.row_version) + 1);
  if (action === 'instruct') {
    await ctx.client.query(
      `UPDATE app.shipment SET status='INSTRUCTED',updated_at=clock_timestamp(),updated_by=$3,row_version=row_version+1
       WHERE company_id=$1 AND id=$2`, [ctx.companyId, shipment.id, ctx.memberId]);
    return { shipment: { id: shipment.id, status: 'INSTRUCTED', row_version: nextVer } };
  }
  if (action === 'cancel') {
    await ctx.client.query(
      `UPDATE app.shipment SET status='CANCELLED',cancelled_at=clock_timestamp(),cancelled_by=$3,
       cancel_reason=$4,updated_at=clock_timestamp(),updated_by=$3,row_version=row_version+1
       WHERE company_id=$1 AND id=$2`, [ctx.companyId, shipment.id, ctx.memberId, ctx.input.reason]);
    await ctx.client.query(
      `UPDATE app.shipment_line SET cancelled_at=clock_timestamp(),cancelled_by=$3,cancel_reason=$4,
       updated_at=clock_timestamp(),updated_by=$3 WHERE company_id=$1 AND shipment_id=$2 AND cancelled_at IS NULL`,
      [ctx.companyId, shipment.id, ctx.memberId, ctx.input.reason]);
    return { shipment: { id: shipment.id, status: 'CANCELLED', row_version: nextVer } };
  }
  const sLines = await ctx.client.query<{ id: string; sales_order_line_id: string; item_id: string; quantity: string }>(
    `SELECT id,sales_order_line_id,item_id,quantity FROM app.shipment_line
     WHERE company_id=$1 AND shipment_id=$2 AND cancelled_at IS NULL ORDER BY item_id,id FOR UPDATE`,
    [ctx.companyId, shipment.id]);
  if (!sLines.rows.length) throw new HttpError(400, 'BAD_REQUEST', '출하 라인이 없습니다');
  const locRes = await ctx.client.query<{ id: string }>(
    `SELECT l.id FROM app.stock_location l JOIN app.warehouse w ON w.company_id=l.company_id AND w.id=l.warehouse_id
     WHERE l.company_id=$1 AND l.cancelled_at IS NULL AND w.cancelled_at IS NULL AND w.status='ACTIVE'
       AND l.location_type='INTERNAL' AND ($2::uuid IS NULL OR l.branch_id IS NULL OR l.branch_id=$2)
     ORDER BY l.id LIMIT 1`, [ctx.companyId, shipment.branch_id]);
  const fromLoc = locRes.rows[0]?.id;
  if (!fromLoc) throw new HttpError(409, 'LOCATION_REQUIRED', '출고 위치를 찾을 수 없습니다');
  const today = todayKst();
  let lineSupply = 0; let lineTax = 0;
  for (const line of sLines.rows) {
    const movNo = await nextDocumentNo(ctx.client, 'MOV', null, today);
    const oLine = (await ctx.client.query<{ unit_price: string; supply_amount_krw: string; tax_amount_krw: string; quantity: string }>(
      `SELECT unit_price,supply_amount_krw,tax_amount_krw,quantity FROM app.sales_order_line
       WHERE company_id=$1 AND id=$2`, [ctx.companyId, line.sales_order_line_id])).rows[0];
    if (oLine) {
      const ratio = new Big(line.quantity).div(oLine.quantity);
      lineSupply += Number(new Big(oLine.supply_amount_krw).times(ratio).round());
      lineTax += Number(new Big(oLine.tax_amount_krw).times(ratio).round());
    }
    await ctx.client.query(
      `INSERT INTO app.stock_movement
        (id,company_id,branch_id,movement_no,item_id,from_location_id,quantity,unit_price,amount_krw,
         movement_date,movement_type,source_type,source_id,status,idempotency_key,created_by,updated_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'ISSUE','SHIPMENT',$11,'POSTED',$12,$13,$13)`,
      [crypto.randomUUID(), ctx.companyId, shipment.branch_id, movNo, line.item_id, fromLoc,
       line.quantity, oLine?.unit_price ?? '0', oLine?.supply_amount_krw ?? '0', today,
       shipment.id, `${shipment.id}:sm:${line.id}`, ctx.memberId]);
  }
  const order = await readOrder(ctx, shipment.sales_order_id!, true);
  const docNo = (await ctx.client.query<{ document_no: string }>(
    `SELECT document_no FROM app.shipment WHERE id=$1`, [shipment.id])).rows[0].document_no;
  const journal = await isLinkEnabled(ctx.client, ctx.companyId, 'L2') ? await createSalesJournalEntry({
    client: ctx.client, companyId: ctx.companyId, branchId: shipment.branch_id, user_id: ctx.user_id,
    shipmentId: shipment.id, shipmentDocNo: docNo, partyId: order.party_id,
    supplyAmount: lineSupply, taxAmount: lineTax, totalAmount: lineSupply + lineTax,
    idempotencyKey: ctx.idempotencyKey,
  }) : null;
  await ctx.client.query(
    `UPDATE app.shipment SET status='SHIPPED',shipped_at=clock_timestamp(),updated_at=clock_timestamp(),
     updated_by=$3,row_version=row_version+1 WHERE company_id=$1 AND id=$2`,
    [ctx.companyId, shipment.id, ctx.memberId]);
  const remRes = await ctx.client.query<{ rem: string }>(
    `SELECT (l.quantity - COALESCE((
       SELECT sum(sl.quantity) FROM app.shipment_line sl JOIN app.shipment s ON s.company_id=sl.company_id AND s.id=sl.shipment_id
       WHERE sl.company_id=l.company_id AND sl.sales_order_line_id=l.id AND sl.cancelled_at IS NULL
         AND s.cancelled_at IS NULL AND s.status='SHIPPED'), 0))::text AS rem
     FROM app.sales_order_line l WHERE l.company_id=$1 AND l.sales_order_id=$2 AND l.cancelled_at IS NULL`,
    [ctx.companyId, order.id]);
  const allFulfilled = remRes.rows.every(r => new Big(r.rem).lte(0));
  await ctx.client.query(
    `UPDATE app.sales_order SET status=$3,updated_at=clock_timestamp(),updated_by=$4,
     row_version=row_version+1 WHERE company_id=$1 AND id=$2`,
    [ctx.companyId, order.id, allFulfilled ? 'FULFILLED' : 'PARTIALLY_FULFILLED', ctx.memberId]);
  return { shipment: { id: shipment.id, status: 'SHIPPED', row_version: nextVer }, journal_entry: journal, ...(journal ? {} : { skippedLinks: ['L2'] }) };
}
