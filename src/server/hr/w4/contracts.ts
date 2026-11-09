import { z } from 'zod';
import type { RouteContext } from '@/server/http/types';
import { HttpError } from '@/server/http/errors';
import { assertContext, date, dependencyUnavailable, lockAttendance, requirePermission, rowVersion, text, uuid } from './schema';
import { requireEmployee } from './employee';

const contractInput = z.object({
  employee_id: uuid, starts_on: date, ends_on: date.nullable(), contract_type: text(100),
}).strict().refine(value => value.ends_on === null || value.ends_on >= value.starts_on);
export const contractsSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('create'), contract: contractInput }).strict(),
  z.object({ action: z.literal('cancel'), id: uuid, row_version: rowVersion, reason: text(500) }).strict(),
  z.object({ action: z.literal('sign'), id: uuid, row_version: rowVersion, signature_file_id: uuid }).strict(),
  z.object({ action: z.literal('attach'), id: uuid, row_version: rowVersion, file_id: uuid }).strict(),
]);

export async function saveContract(ctx: RouteContext<z.infer<typeof contractsSchema>>) {
  assertContext(ctx);
  const { client, companyId, memberId, input } = ctx;
  const branch = ctx.branchId ?? null;
  await lockAttendance(client, companyId);
  if (input.action === 'create') {
    const data = input.contract;
    const employee = await requireEmployee(client, companyId, branch, data.employee_id);
    await requirePermission(client, 'create', 'employment_contract', employee.branch_id);
    const overlap = await client.query(`SELECT id FROM app.employment_contract WHERE company_id=$1
      AND employee_id=$2 AND cancelled_at IS NULL AND starts_on<=COALESCE($4::date,'infinity'::date)
      AND COALESCE(ends_on,'infinity'::date)>=$3::date LIMIT 1`,
    [companyId, data.employee_id, data.starts_on, data.ends_on]);
    if (overlap.rowCount) throw new HttpError(409, 'CONTRACT_OVERLAP', 'Overlapping contract');
    const result = await client.query(`INSERT INTO app.employment_contract
      (company_id,branch_id,employee_id,starts_on,ends_on,contract_type,created_by,updated_by)
      VALUES ($1,$2,$3,$4::date,$5::date,$6,$7,$7) RETURNING id,row_version,status`,
    [companyId, employee.branch_id, data.employee_id, data.starts_on, data.ends_on, data.contract_type, memberId]);
    return result.rows[0];
  }
  const result = await client.query(`SELECT id,branch_id,row_version FROM app.employment_contract
    WHERE company_id=$1 AND id=$2 AND ($3::uuid IS NULL OR branch_id=$3) AND cancelled_at IS NULL FOR UPDATE`,
  [companyId, input.id, branch]);
  const contract = result.rows[0];
  if (!contract) throw new HttpError(404, 'CONTRACT_NOT_FOUND', 'Contract not found');
  await requirePermission(client, input.action === 'cancel' ? 'cancel' : 'update', 'employment_contract', contract.branch_id);
  if (contract.row_version !== input.row_version) throw new HttpError(409, 'ROW_VERSION_CONFLICT', 'Stale row version');
  if (input.action === 'sign' || input.action === 'attach') dependencyUnavailable('CONTRACT_SIGNATURE_FILES');
  await client.query(`UPDATE app.employment_contract SET cancelled_at=clock_timestamp(),cancelled_by=$3,
    cancel_reason=$4,updated_by=$3 WHERE company_id=$1 AND id=$2`, [companyId, input.id, memberId, input.reason]);
  return { id: input.id, cancelled: true };
}
