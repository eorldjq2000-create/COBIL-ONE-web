import type { RouteContext } from '@/server/http/types';
import { HttpError } from '@/server/http/errors';
import { dependencyBlocked, requirePathId } from './schema';
import { readShipment, requireRowPermission, requireVersion } from './reservation';

async function requireAssignment(ctx: RouteContext, driverId: string, vehicleId: string,
  branch: string | null, action = 'create') {
  const driver = await ctx.client.query(`SELECT branch_id FROM app.driver WHERE company_id=$1 AND id=$2
    AND cancelled_at IS NULL AND status='ACTIVE' AND ($3::uuid IS NULL OR branch_id IS NULL OR branch_id=$3)`,
  [ctx.companyId, driverId, branch]);
  const vehicle = await ctx.client.query(`SELECT branch_id FROM app.vehicle WHERE company_id=$1 AND id=$2
    AND cancelled_at IS NULL AND status='ACTIVE' AND ($3::uuid IS NULL OR branch_id IS NULL OR branch_id=$3)`,
  [ctx.companyId, vehicleId, branch]);
  if (!driver.rows.length || !vehicle.rows.length) {
    throw new HttpError(404, 'NOT_FOUND', '자원을 찾을 수 없습니다');
  }
  for (const row of [...driver.rows, ...vehicle.rows]) {
    await requireRowPermission(ctx, row.branch_id, 'dispatch_sheet', action);
  }
}

export async function createDispatch(ctx: RouteContext): Promise<never> {
  const branch = ctx.branchId ?? null;
  await requireAssignment(ctx, ctx.input.driver_id, ctx.input.vehicle_id, branch);
  for (const id of [...ctx.input.shipment_ids].sort()) {
    const shipment = await readShipment(ctx, id, 'read', true);
    if (!['PICKED', 'SHIPPED'].includes(shipment.status)) {
      throw new HttpError(409, 'INVALID_STATE', '출하 상태가 일치하지 않습니다');
    }
    await requireAssignment(ctx, ctx.input.driver_id, ctx.input.vehicle_id, shipment.branch_id ?? branch);
  }
  // dispatch_sheet에 출하 연결·중복 배정 제약이 없다. JSON/outbox로 관계를 숨겨 만들지 않는다.
  return dependencyBlocked('LOGISTICS_DISPATCH_CONTRACT_REQUIRED');
}

export async function releaseDispatch(ctx: RouteContext) {
  const result = await ctx.client.query(`SELECT id,branch_id,driver_id,vehicle_id,status,row_version
    FROM app.dispatch_sheet WHERE company_id=$1 AND id=$2 AND cancelled_at IS NULL FOR UPDATE`,
  [ctx.companyId, requirePathId(ctx.params.id)]);
  const row = result.rows[0];
  if (!row) throw new HttpError(404, 'NOT_FOUND', '자원을 찾을 수 없습니다');
  await requireRowPermission(ctx, row.branch_id, 'dispatch_sheet', 'approve');
  requireVersion(row.row_version, ctx.input.row_version);
  if (row.status !== 'DRAFT') throw new HttpError(409, 'INVALID_STATE', '배차 상태가 일치하지 않습니다');
  if (!row.driver_id || !row.vehicle_id) throw new HttpError(409, 'INVALID_REFERENCE', '자원을 찾을 수 없습니다');
  await requireAssignment(ctx, row.driver_id, row.vehicle_id, row.branch_id ?? ctx.branchId ?? null, 'approve');
  const nextVer = String(Number(row.row_version) + 1);
  await ctx.client.query(
    `UPDATE app.dispatch_sheet SET status='RELEASED',updated_at=clock_timestamp(),updated_by=$3,row_version=row_version+1
     WHERE company_id=$1 AND id=$2`,
    [ctx.companyId, row.id, ctx.memberId]
  );
  return { dispatch: { id: row.id, status: 'RELEASED', row_version: nextVer } };
}
