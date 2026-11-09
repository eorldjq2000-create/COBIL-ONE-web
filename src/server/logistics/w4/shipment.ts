import crypto from 'node:crypto';
import Big from 'big.js';
import type { RouteContext } from '@/server/http/types';
import { HttpError } from '@/server/http/errors';
import { nextDocumentNo } from '@/server/db/documentNo';
import { createSalesJournalEntry } from '@/server/finance/createSalesJournalEntry';
import { todayKst } from '@/server/time/kstDate';
import { dependencyBlocked, requirePathId, type CreateShipmentInput } from './schema';
import { readOrder, readShipment, requireLocation, requireReservationContract, requireVersion } from './reservation';

type OrderLine = {
  id: string; item_id: string; quantity: string; unit_price: string;
  supply_amount_krw: string; tax_amount_krw: string;
};

async function validatePartyAndCarrier(
  ctx: RouteContext<CreateShipmentInput>, partyId: string, branchId: string | null) {
  const party = await ctx.client.query(`SELECT id FROM app.party WHERE company_id=$1 AND id=$2
    AND cancelled_at IS NULL AND status='ACTIVE'`, [ctx.companyId, partyId]);
  if (!party.rows.length) throw new HttpError(409, 'INVALID_REFERENCE', '자원을 찾을 수 없습니다');
  if (ctx.input.carrier_id) {
    const carrier = await ctx.client.query(`SELECT id FROM app.carrier WHERE company_id=$1 AND id=$2
      AND cancelled_at IS NULL AND status='ACTIVE' AND ($3::uuid IS NULL OR branch_id IS NULL OR branch_id=$3)`,
    [ctx.companyId, ctx.input.carrier_id, branchId]);
    if (!carrier.rows.length) throw new HttpError(404, 'NOT_FOUND', '자원을 찾을 수 없습니다');
  }
}

async function validateItems(client: RouteContext['client'], companyId: string, items: string[]) {
  const validItems = await client.query(`SELECT id FROM app.item WHERE company_id=$1 AND id=ANY($2::uuid[])
    AND status='ACTIVE' AND cancelled_at IS NULL`, [companyId, items]);
  if (validItems.rows.length !== items.length) {
    throw new HttpError(409, 'INVALID_REFERENCE', '자원을 찾을 수 없습니다');
  }
}

async function createPartialShipment(
  ctx: RouteContext<CreateShipmentInput>,
  order: Awaited<ReturnType<typeof readOrder>>,
  reqLines: NonNullable<CreateShipmentInput['lines']>,
) {
  const { client, companyId, memberId, input } = ctx;
  if (reqLines.some(line => line.reservation_id)) requireReservationContract();
  const lines = await client.query<OrderLine>(`SELECT id,item_id,quantity,unit_price,supply_amount_krw,tax_amount_krw
    FROM app.sales_order_line WHERE company_id=$1 AND sales_order_id=$2 AND cancelled_at IS NULL
    ORDER BY item_id,id FOR UPDATE`, [companyId, order.id]);
  if (!lines.rows.length) throw new HttpError(400, 'BAD_REQUEST', '주문 라인이 없습니다');
  const lineMap = new Map(lines.rows.map(line => [line.id, line]));
  for (const reqLine of reqLines) {
    if (!lineMap.has(reqLine.sales_order_line_id)) {
      throw new HttpError(409, 'INVALID_REFERENCE', '자원을 찾을 수 없습니다');
    }
  }
  const items = [...new Set(reqLines.map(line => lineMap.get(line.sales_order_line_id)!.item_id))];
  await validateItems(client, companyId, items);
  await validatePartyAndCarrier(ctx, order.party_id, order.branch_id ?? ctx.branchId ?? null);

  const remainingQuery = await client.query<{ id: string; remaining: string }>(
    `SELECT l.id, (l.quantity - COALESCE((
       SELECT sum(sl.quantity) FROM app.shipment_line sl
       JOIN app.shipment s ON s.company_id=sl.company_id AND s.id=sl.shipment_id
       WHERE sl.company_id=l.company_id AND sl.sales_order_line_id=l.id AND sl.cancelled_at IS NULL
         AND s.cancelled_at IS NULL AND s.status<>'CANCELLED'
     ), 0))::text AS remaining
     FROM app.sales_order_line l
     WHERE l.company_id=$1 AND l.sales_order_id=$2 AND l.cancelled_at IS NULL`,
    [companyId, order.id]);
  const remainingMap = new Map(remainingQuery.rows.map(row => [row.id, new Big(row.remaining)]));
  for (const reqLine of reqLines) {
    const rem = remainingMap.get(reqLine.sales_order_line_id) ?? new Big(0);
    if (rem.minus(reqLine.quantity).lt(0)) {
      throw new HttpError(409, 'INSUFFICIENT_STOCK', '재고 부족 또는 비즈니스 제약조건 위반입니다');
    }
    remainingMap.set(reqLine.sales_order_line_id, rem.minus(reqLine.quantity));
  }

  const shipmentId = crypto.randomUUID();
  const today = todayKst();
  const documentNo = await nextDocumentNo(client, 'SHP', null, today);
  const branch = order.branch_id ?? ctx.branchId ?? null;
  await client.query(`INSERT INTO app.shipment
    (id,company_id,branch_id,document_no,carrier_id,sales_order_id,tracking_no,status,created_by,updated_by)
    VALUES ($1,$2,$3,$4,$5,$6,$7,'PLANNED',$8,$8)`,
  [shipmentId, companyId, branch, documentNo, input.carrier_id ?? null, order.id, input.tracking_no ?? null, memberId]);
  for (const reqLine of reqLines) {
    const line = lineMap.get(reqLine.sales_order_line_id)!;
    await client.query(`INSERT INTO app.shipment_line
      (id,company_id,branch_id,shipment_id,sales_order_line_id,item_id,quantity,created_by,updated_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8)`,
    [crypto.randomUUID(), companyId, branch, shipmentId, line.id, line.item_id, reqLine.quantity, memberId]);
  }
  return { shipment: { id: shipmentId, document_no: documentNo, sales_order_id: order.id, status: 'PLANNED' } };
}

export async function createShipment(ctx: RouteContext<CreateShipmentInput>) {
  const { client, companyId, memberId, input } = ctx;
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
  await validatePartyAndCarrier(ctx, order.party_id, order.branch_id ?? ctx.branchId ?? null);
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
  const journal = await createSalesJournalEntry({ client, companyId, branchId: branch, user_id: ctx.user_id,
    shipmentId, shipmentDocNo: documentNo, partyId: order.party_id,
    supplyAmount: Number(supply), taxAmount: Number(tax), totalAmount: Number(supply + tax),
    idempotencyKey: ctx.idempotencyKey });
  await client.query(`UPDATE app.shipment SET status='SHIPPED',shipped_at=clock_timestamp(),
    updated_at=clock_timestamp(),updated_by=$3,row_version=row_version+1 WHERE company_id=$1 AND id=$2`,
  [companyId, shipmentId, memberId]);
  await client.query(`UPDATE app.sales_order SET status='FULFILLED',updated_at=clock_timestamp(),
    updated_by=$3,row_version=row_version+1 WHERE company_id=$1 AND id=$2`, [companyId, order.id, memberId]);
  return { shipment: { id: shipmentId, document_no: documentNo, sales_order_id: order.id, status: 'SHIPPED' },
    journal_entry: journal };
}

export async function shipmentAction(ctx: RouteContext, action: 'instruct' | 'confirm' | 'cancel'): Promise<never> {
  const shipment = await readShipment(ctx, requirePathId(ctx.params.id), action === 'cancel' ? 'cancel' : 'update', true);
  requireVersion(shipment.row_version, ctx.input.row_version);
  const allowed = action === 'instruct' ? ['PLANNED'] : action === 'confirm' ? ['INSTRUCTED', 'PICKED']
    : ['PLANNED', 'INSTRUCTED', 'PICKED'];
  if (!allowed.includes(shipment.status)) {
    throw new HttpError(409, 'INVALID_STATE', '출하 상태가 일치하지 않습니다');
  }
  return dependencyBlocked(action === 'cancel' ? 'LOGISTICS_RETURN_CONTRACT_REQUIRED'
    : 'LOGISTICS_RESERVATION_CONTRACT_REQUIRED');
}
