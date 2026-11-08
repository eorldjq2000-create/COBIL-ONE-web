import type { RouteContext } from '@/server/http/types';
import { HttpError } from '@/server/http/errors';
import { can, type PermissionGrant } from '@/server/authz/can';
import { dependencyBlocked, requirePathId, requireScope } from './schema';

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
