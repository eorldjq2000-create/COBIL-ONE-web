import type { RouteContext } from '@/server/http/types';
import { HttpError } from '@/server/http/errors';
import { dependencyBlocked, requirePathId } from './schema';
import { readShipment, requireRowPermission, requireVersion } from './reservation';

export async function closeFreight(ctx: RouteContext): Promise<never> {
  const result = await ctx.client.query(`SELECT branch_id,shipment_id,status,row_version FROM app.freight_cost
    WHERE company_id=$1 AND id=$2 AND cancelled_at IS NULL FOR UPDATE`,
  [ctx.companyId, requirePathId(ctx.params.id)]);
  const row = result.rows[0];
  if (!row) throw new HttpError(404, 'NOT_FOUND', '자원을 찾을 수 없습니다');
  await requireRowPermission(ctx, row.branch_id, 'freight_cost', 'approve');
  requireVersion(row.row_version, ctx.input.row_version);
  if (row.status !== 'ESTIMATED') throw new HttpError(409, 'INVALID_STATE', '운임 상태가 일치하지 않습니다');
  const shipment = await readShipment(ctx, row.shipment_id, 'read');
  if (!['SHIPPED', 'DELIVERED'].includes(shipment.status)) {
    throw new HttpError(409, 'INVALID_STATE', '출하 상태가 일치하지 않습니다');
  }
  // 매출 전표 함수를 운임 비용 전표로 재사용하거나 확정 상태만 먼저 쓰지 않는다.
  return dependencyBlocked('LOGISTICS_FREIGHT_JOURNAL_CONTRACT_REQUIRED');
}
