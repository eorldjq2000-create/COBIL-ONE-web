import { z } from 'zod';
import type { RouteContext } from '@/server/http/types';
import { HttpError } from '@/server/http/errors';
import { money } from '@/server/engines/payroll/schema';
import { assertContext, date, dependencyUnavailable, lockAttendance, requirePermission, rowVersion, text, uuid } from './schema';
import { requireEmployee } from './employee';

const profileInput = z.object({
  employee_id: uuid, insurance_type: z.enum(['PENSION', 'HEALTH', 'EMPLOYMENT', 'INDUSTRIAL']),
  acquired_on: date, lost_on: date.nullable(), monthly_compensation_krw: money.nullable(),
  industrial_rate_ppm: z.number().int().min(0).max(1000000).nullable(),
}).strict().refine(p => (p.lost_on === null || p.lost_on > p.acquired_on) &&
  (p.insurance_type === 'INDUSTRIAL' ? p.industrial_rate_ppm !== null : p.industrial_rate_ppm === null));
const versioned = { id: uuid, row_version: rowVersion };
export const insuranceSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('create-profile'), profile: profileInput }).strict(),
  z.object({ action: z.literal('create-events'), events: z.array(z.object({
    insurance_profile_id: uuid, event_type: z.enum(['ACQUIRE', 'LOSS', 'CHANGE']), event_date: date,
  }).strict()).min(1).max(500) }).strict(),
  z.object({ action: z.literal('generate'), ...versioned }).strict(),
  z.object({ action: z.literal('confirm'), ...versioned, file_id: uuid }).strict(),
  z.object({ action: z.literal('submit'), ...versioned }).strict(),
  z.object({ action: z.literal('reconcile'), ...versioned, receipt_file_id: uuid }).strict(),
  z.object({ action: z.literal('cancel'), ...versioned, reason: text(500) }).strict(),
]);

export async function actOnInsurance(ctx: RouteContext<z.infer<typeof insuranceSchema>>) {
  assertContext(ctx);
  const { client, companyId, memberId, input } = ctx;
  await lockAttendance(client, companyId);
  const branch = ctx.branchId ?? null;
  await requirePermission(client, 'approve', 'payroll_result', branch);
  if (input.action === 'create-profile') {
    const data = input.profile;
    const employee = await requireEmployee(client, companyId, branch, data.employee_id);
    await requirePermission(client, 'approve', 'payroll_result', employee.branch_id);
    await requirePermission(client, 'create', 'insurance_profile', employee.branch_id);
    const existing = await client.query(`SELECT id FROM app.insurance_profile WHERE company_id=$1
      AND employee_id=$2 AND insurance_type=$3 AND cancelled_at IS NULL
      AND (acquired_on IS NULL OR acquired_on<COALESCE($5::date,'infinity'::date))
      AND COALESCE(lost_on,'infinity'::date)>$4::date`,
    [companyId, data.employee_id, data.insurance_type, data.acquired_on, data.lost_on]);
    if (existing.rowCount) throw new HttpError(409, 'INSURANCE_OVERLAP', 'Overlapping insurance profile');
    const result = await client.query(`INSERT INTO app.insurance_profile
      (company_id,branch_id,employee_id,insurance_type,acquired_on,lost_on,monthly_compensation_krw,
      industrial_rate_ppm,created_by,updated_by) VALUES ($1,$2,$3,$4,$5::date,$6::date,$7,$8,$9,$9)
      RETURNING id,row_version,status`, [companyId, employee.branch_id, data.employee_id, data.insurance_type,
      data.acquired_on, data.lost_on, data.monthly_compensation_krw, data.industrial_rate_ppm, memberId]);
    return result.rows[0];
  }
  if (input.action === 'create-events') {
    const keys = input.events.map(e => `${e.insurance_profile_id}:${e.event_type}:${e.event_date}`);
    if (new Set(keys).size !== keys.length) throw new HttpError(409, 'DUPLICATE_EVENT', 'Duplicate event');
    const ids: string[] = [];
    for (const data of input.events) {
      const profile = await client.query(`SELECT id,employee_id,branch_id,status FROM app.insurance_profile
        WHERE company_id=$1 AND id=$2 AND ($3::uuid IS NULL OR branch_id=$3)
        AND cancelled_at IS NULL FOR UPDATE`, [companyId, data.insurance_profile_id, branch]);
      const row = profile.rows[0];
      if (!row || row.status !== 'ACTIVE') throw new HttpError(403, 'PROFILE_SCOPE', 'Profile is unavailable');
      const employee = await requireEmployee(client, companyId, branch, row.employee_id);
      if (employee.branch_id !== row.branch_id) throw new HttpError(409, 'PROFILE_SCOPE', 'Profile branch mismatch');
      await requirePermission(client, 'approve', 'payroll_result', row.branch_id);
      await requirePermission(client, 'create', 'insurance_event', row.branch_id);
      const duplicate = await client.query(`SELECT id FROM app.insurance_event WHERE company_id=$1
        AND insurance_profile_id=$2 AND event_type=$3 AND event_date=$4::date AND cancelled_at IS NULL`,
      [companyId, row.id, data.event_type, data.event_date]);
      if (duplicate.rowCount) throw new HttpError(409, 'DUPLICATE_EVENT', 'Duplicate event');
      const created = await client.query(`INSERT INTO app.insurance_event
        (company_id,branch_id,insurance_profile_id,event_type,event_date,payload_snapshot,created_by,updated_by)
        VALUES ($1,$2,$3,$4,$5::date,'{}',$6,$6) RETURNING id`,
      [companyId, row.branch_id, row.id, data.event_type, data.event_date, memberId]);
      ids.push(created.rows[0].id);
    }
    return { ids, status: 'PENDING' };
  }
  const event = await client.query(`SELECT id,branch_id,row_version,status FROM app.insurance_event
    WHERE company_id=$1 AND id=$2 AND ($3::uuid IS NULL OR branch_id=$3) AND cancelled_at IS NULL FOR UPDATE`,
  [companyId, input.id, branch]);
  const row = event.rows[0];
  if (!row) throw new HttpError(404, 'NOT_FOUND', 'Insurance event not found');
  await requirePermission(client, 'approve', 'payroll_result', row.branch_id);
  await requirePermission(client, 'approve', 'insurance_event', row.branch_id);
  if (row.row_version !== input.row_version) throw new HttpError(409, 'ROW_VERSION_CONFLICT', 'Stale row version');
  dependencyUnavailable('INSURANCE_FILING_FILES');
}
