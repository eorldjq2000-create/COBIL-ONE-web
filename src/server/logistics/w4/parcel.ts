import type { RouteContext } from '@/server/http/types';
import { HttpError } from '@/server/http/errors';
import { todayKst } from '@/server/time/kstDate';
import { dependencyBlocked, requirePathId } from './schema';
import { readShipment, requireRowPermission, requireVersion } from './reservation';

export async function queueParcel(ctx: RouteContext): Promise<never> {
  const shipment = await readShipment(ctx, ctx.input.shipment_id, 'read', true);
  await requireRowPermission(ctx, shipment.branch_id, 'parcel_issue', 'create');
  if (shipment.status !== 'SHIPPED') throw new HttpError(409, 'INVALID_STATE', '출하 상태가 일치하지 않습니다');
  const contract = await ctx.client.query(`SELECT p.branch_id,p.carrier_id,
    (p.status='ACTIVE' AND c.status='ACTIVE' AND c.cancelled_at IS NULL
      AND p.starts_on<=$3::date AND (p.ends_on IS NULL OR p.ends_on>=$3::date)) AS available
    FROM app.parcel_contract p JOIN app.carrier c ON c.company_id=p.company_id AND c.id=p.carrier_id
    WHERE p.company_id=$1 AND p.id=$2 AND p.cancelled_at IS NULL
      AND ($4::uuid IS NULL OR p.branch_id IS NULL OR p.branch_id=$4)
      AND ($4::uuid IS NULL OR c.branch_id IS NULL OR c.branch_id=$4)`,
  [ctx.companyId, ctx.input.contract_id, todayKst(), shipment.branch_id ?? ctx.branchId]);
  const row = contract.rows[0];
  if (!row) throw new HttpError(404, 'NOT_FOUND', '자원을 찾을 수 없습니다');
  await requireRowPermission(ctx, row.branch_id, 'parcel_contract', 'read');
  if (!row.available || (shipment.carrier_id && shipment.carrier_id !== row.carrier_id)) {
    throw new HttpError(409, 'INVALID_REFERENCE', '택배 계약을 사용할 수 없습니다');
  }
  // 업체 요청 식별자·조회 복구·lease 계약 없이 작업만 쌓으면 재시도 시 중복 발행된다.
  return dependencyBlocked('LOGISTICS_PARCEL_EXECUTOR_REQUIRED');
}

export async function retryParcel(ctx: RouteContext): Promise<never> {
  const result = await ctx.client.query(`SELECT branch_id,shipment_id,status,row_version FROM app.parcel_issue
    WHERE company_id=$1 AND id=$2 AND cancelled_at IS NULL FOR UPDATE`,
  [ctx.companyId, requirePathId(ctx.params.id)]);
  const row = result.rows[0];
  if (!row) throw new HttpError(404, 'NOT_FOUND', '자원을 찾을 수 없습니다');
  await requireRowPermission(ctx, row.branch_id, 'parcel_issue', 'update');
  requireVersion(row.row_version, ctx.input.row_version);
  if (!['OPEN', 'FAILED'].includes(row.status) || !row.shipment_id) {
    throw new HttpError(409, 'INVALID_STATE', '택배 작업 상태가 일치하지 않습니다');
  }
  await readShipment(ctx, row.shipment_id, 'read');
  return dependencyBlocked('LOGISTICS_PARCEL_EXECUTOR_REQUIRED');
}
