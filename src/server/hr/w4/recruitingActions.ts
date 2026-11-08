import { z } from 'zod';
import type { RouteContext } from '@/server/http/types';
import { HttpError } from '@/server/http/errors';
import { assertContext, date, dependencyUnavailable, lockAttendance, requirePermission, rowVersion, text, uuid } from './schema';

export const hireSchema = z.object({ row_version: rowVersion, employee_no: text(50), hired_on: date }).strict();
export async function hireApplication(ctx: RouteContext<z.infer<typeof hireSchema>>) {
  assertContext(ctx);
  const id = uuid.safeParse(ctx.params.id);
  if (!id.success) throw new HttpError(400, 'INVALID_ID', 'Invalid identifier');
  await lockAttendance(ctx.client, ctx.companyId);
  const result = await ctx.client.query(`SELECT a.id,a.branch_id,a.row_version,a.status,
    c.status AS candidate_status,c.retention_until IS NOT NULL AND c.retention_until>=CURRENT_DATE AS retained
    FROM app.application a JOIN app.candidate c ON c.company_id=a.company_id AND c.id=a.candidate_id
    WHERE a.company_id=$1 AND a.id=$2 AND ($3::uuid IS NULL OR a.branch_id=$3)
    AND a.cancelled_at IS NULL AND c.cancelled_at IS NULL FOR UPDATE OF a,c`,
  [ctx.companyId, id.data, ctx.branchId ?? null]);
  const row = result.rows[0];
  if (!row) throw new HttpError(404, 'NOT_FOUND', 'Application not found');
  await requirePermission(ctx.client, 'approve', 'application', row.branch_id);
  await requirePermission(ctx.client, 'read', 'candidate', row.branch_id);
  await requirePermission(ctx.client, 'create', 'employee', row.branch_id);
  if (row.row_version !== ctx.input.row_version || row.status !== 'OFFERED' ||
    row.candidate_status !== 'ACTIVE' || !row.retained) {
    throw new HttpError(409, 'HIRING_CONFLICT', 'Application is not eligible for hiring');
  }
  // B seats, C identity/decryption and a unique application-to-employee link must all join.
  dependencyUnavailable('RECRUITING_HIRE_SEATS');
}
