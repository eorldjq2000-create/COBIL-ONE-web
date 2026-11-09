import crypto from 'node:crypto';
import Big from 'big.js';
import type { RouteContext } from '@/server/http/types';
import { HttpError } from '@/server/http/errors';
import { can, type PermissionGrant } from '@/server/authz/can';
import { nextDocumentNo } from '@/server/db/documentNo';
import { todayKst } from '@/server/time/kstDate';
import { dependencyBlocked, requirePathId, requireScope, type CreateShipmentInput } from './schema';

type OrderLine = {
  id: string; item_id: string; quantity: string; unit_price: string;
  supply_amount_krw: string; tax_amount_krw: string;
};

export async function requireRowPermission(ctx: RouteContext, branch: string | null,
  resourceType: string, action: string) {
  requireScope(ctx);
  if (ctx.branchId && branch && ctx.branchId.toLowerCase() !== branch.toLowerCase()) {
    throw new HttpError(403, 'FORBIDDEN', '해당 리소스 또는 지점에 대한 접근 권한이 없습니다');
  }
  const grants = await ctx.client.query<PermissionGrant>(
    `SELECT company_id,member_id,action,resource_type,scope_type,scope_id,valid_from,valid_to,cancelled_at
     FROM app.permission_grant WHERE company_id=$1 AND member_id=$2 AND cancelled_at IS NULL
       AND valid_from<=clock_timestamp() AND (valid_to IS NULL OR valid_to>clock_timestamp())`,
    [ctx.companyId, ctx.memberId]);
  if (!can({ id: ctx.memberId, companyId: ctx.companyId }, action,
    { type: resourceType, companyId: ctx.companyId, branchId: branch }, grants.rows)) {
    throw new HttpError(403, 'FORBIDDEN', '요청 작업을 수행할 권한이 없습니다');
  }
}

export async function readOrder(ctx: RouteContext, orderId: string, lock = false) {
  requireScope(ctx);
  const result = await ctx.client.query<{
    id: string; branch_id: string | null; status: string; document_no: string; party_id: string;
    supply_amount_krw: string; tax_amount_krw: string; total_amount_krw: string;
  }>(`SELECT id,branch_id,status,document_no,party_id,supply_amount_krw,tax_amount_krw,total_amount_krw
      FROM app.sales_order WHERE company_id=$1 AND id=$2 AND cancelled_at IS NULL
      ${lock ? 'FOR UPDATE' : ''}`, [ctx.companyId, orderId]);
  const order = result.rows[0];
  if (!order) throw new HttpError(404, 'NOT_FOUND', '주문을 찾을 수 없습니다');
  await requireRowPermission(ctx, order.branch_id, 'shipment', lock ? 'create' : 'read');
  if (!['APPROVED', 'PARTIALLY_FULFILLED'].includes(order.status)) {
    throw new HttpError(409, 'INVALID_STATE', '확정된 주문만 출고할 수 있습니다');
  }
  return order;
}

export async function requireLocation(ctx: RouteContext, id: string, branch: string | null, action = 'create') {
  const result = await ctx.client.query<{ branch_id: string | null }>(
    `SELECT l.branch_id FROM app.stock_location l
     JOIN app.warehouse w ON w.company_id=l.company_id AND w.id=l.warehouse_id
     WHERE l.company_id=$1 AND l.id=$2 AND l.cancelled_at IS NULL AND w.cancelled_at IS NULL
       AND w.status='ACTIVE' AND l.location_type='INTERNAL'
       AND ($3::uuid IS NULL OR l.branch_id IS NULL OR l.branch_id=$3)
       AND ($3::uuid IS NULL OR w.branch_id IS NULL OR w.branch_id=$3)`,
    [ctx.companyId, id, branch ?? ctx.branchId]);
  if (!result.rows.length) throw new HttpError(404, 'NOT_FOUND', '자원을 찾을 수 없습니다');
  const actualBranch = result.rows[0].branch_id;
  if (actualBranch) await requireRowPermission(ctx, actualBranch, 'shipment', action);
}

export async function validatePartyAndCarrier(
  client: RouteContext['client'], companyId: string, partyId: string,
  carrierId?: string, branchId?: string | null) {
  const party = await client.query(`SELECT id FROM app.party WHERE company_id=$1 AND id=$2
    AND cancelled_at IS NULL AND status='ACTIVE'`, [companyId, partyId]);
  if (!party.rows.length) throw new HttpError(409, 'INVALID_REFERENCE', '자원을 찾을 수 없습니다');
  if (carrierId) {
    const carrier = await client.query(`SELECT id FROM app.carrier WHERE company_id=$1 AND id=$2
      AND cancelled_at IS NULL AND status='ACTIVE' AND ($3::uuid IS NULL OR branch_id IS NULL OR branch_id=$3)`,
    [companyId, carrierId, branchId ?? null]);
    if (!carrier.rows.length) throw new HttpError(404, 'NOT_FOUND', '자원을 찾을 수 없습니다');
  }
}

export async function validateItems(client: RouteContext['client'], companyId: string, items: string[]) {
  const validItems = await client.query(`SELECT id FROM app.item WHERE company_id=$1 AND id=ANY($2::uuid[])
    AND status='ACTIVE' AND cancelled_at IS NULL`, [companyId, items]);
  if (validItems.rows.length !== items.length) {
    throw new HttpError(409, 'INVALID_REFERENCE', '자원을 찾을 수 없습니다');
  }
}

// LOT 귀속·만료·해제와 I의 수불 계약 합류 없이 예약을 출고로 소비하지 않는다.
export function requireReservationContract(): never {
  return dependencyBlocked('LOGISTICS_RESERVATION_CONTRACT_REQUIRED');
}

export function requireVersion(actual: string | number, expected: string) {
  if (String(actual) !== expected) {
    throw new HttpError(409, 'VERSION_CONFLICT', '자원 버전이 일치하지 않습니다');
  }
}

export async function readShipment(ctx: RouteContext, id: string, action: string, lock = false) {
  requireScope(ctx);
  const result = await ctx.client.query<{
    id: string; branch_id: string | null; carrier_id: string | null;
    sales_order_id: string | null; status: string; row_version: string;
  }>(`SELECT id,branch_id,carrier_id,sales_order_id,status,row_version FROM app.shipment
      WHERE company_id=$1 AND id=$2 AND cancelled_at IS NULL ${lock ? 'FOR UPDATE' : ''}`,
  [ctx.companyId, requirePathId(id)]);
  const row = result.rows[0];
  if (!row) throw new HttpError(404, 'NOT_FOUND', '자원을 찾을 수 없습니다');
  await requireRowPermission(ctx, row.branch_id, 'shipment', action);
  return row;
}

export async function createPartialShipment(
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
  await validatePartyAndCarrier(client, companyId, order.party_id, input.carrier_id, order.branch_id ?? ctx.branchId ?? null);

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
