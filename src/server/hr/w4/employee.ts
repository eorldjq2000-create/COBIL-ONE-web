import { z } from 'zod';
import type { PoolClient } from 'pg';
import type { RouteContext } from '@/server/http/types';
import { HttpError } from '@/server/http/errors';
import { assertContext, date, dependencyUnavailable, lockAttendance, requirePermission, rowVersion, text, uuid } from './schema';

export const employeeInput = z.object({
  employee_no: text(50), name: text(200), hired_on: date, terminated_on: date.nullable().optional(),
}).strict().refine(value => !value.terminated_on || value.terminated_on >= value.hired_on);
export const employeeSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('create'), employee: employeeInput }).strict(),
  z.object({ action: z.literal('update'), id: uuid, row_version: rowVersion, employee: employeeInput }).strict(),
  z.object({ action: z.literal('invite'), id: uuid, row_version: rowVersion, email: z.email(), role_id: uuid }).strict(),
  z.object({ action: z.literal('set-organization'), id: uuid, row_version: rowVersion, org_unit_id: uuid }).strict(),
  z.object({ action: z.literal('set-payroll'), id: uuid, row_version: rowVersion, pay_component_id: uuid }).strict(),
]);

export async function requireEmployee(client: PoolClient, company: string, branch: string | null, id: string) {
  const result = await client.query<{ id: string; branch_id: string | null; row_version: string; status: string }>(
    `SELECT id,branch_id,row_version,status FROM app.employee WHERE company_id=$1 AND id=$2
     AND ($3::uuid IS NULL OR branch_id=$3) AND cancelled_at IS NULL FOR UPDATE`, [company, id, branch]);
  if (result.rowCount !== 1) throw new HttpError(403, 'EMPLOYEE_SCOPE', 'Employee is unavailable');
  return result.rows[0];
}

export async function assertPrivateAudit(client: PoolClient, table: string, columns: string[]) {
  // Query the deployed redactor, rather than assuming registry entries protect free text.
  const privilege = await client.query<{ allowed: boolean }>(
    `SELECT has_function_privilege(current_user,'app.redact_audit_jsonb(text,jsonb)','EXECUTE') AS allowed`);
  if (!privilege.rows[0]?.allowed) dependencyUnavailable('AUDIT_PRIVACY');
  const probe = Object.fromEntries(columns.map(column => [column, 'W4_AUDIT_PROBE']));
  const result = await client.query<{ redacted: Record<string, unknown> }>(
    'SELECT app.redact_audit_jsonb($1,$2::jsonb) AS redacted', [table, JSON.stringify(probe)]);
  if (columns.some(column => result.rows[0]?.redacted?.[column] !== '[REDACTED]')) dependencyUnavailable('AUDIT_PRIVACY');
}

export async function createEmployee(client: PoolClient, company: string, branch: string | null,
  member: string | null, input: z.infer<typeof employeeInput>) {
  const data = employeeInput.parse(input);
  await lockAttendance(client, company);
  await requirePermission(client, 'create', 'employee', branch);
  await assertPrivateAudit(client, 'employee', ['name']);
  const result = await client.query<{ id: string; row_version: string; status: string }>(
    `INSERT INTO app.employee (company_id,branch_id,employee_no,name,hired_on,terminated_on,status,created_by,updated_by)
     VALUES ($1,$2,$3,$4,$5::date,$6::date,'ONBOARDING',$7,$7) RETURNING id,row_version,status`,
    [company, branch, data.employee_no, data.name, data.hired_on, data.terminated_on ?? null, member]);
  return result.rows[0];
}

export async function saveEmployee(ctx: RouteContext<z.infer<typeof employeeSchema>>) {
  assertContext(ctx);
  const { client, companyId, memberId, input } = ctx;
  const branch = ctx.branchId ?? null;
  if (input.action === 'create') return createEmployee(client, companyId, branch, memberId, input.employee);
  await lockAttendance(client, companyId);
  const employee = await requireEmployee(client, companyId, branch, input.id);
  await requirePermission(client, 'update', 'employee', employee.branch_id);
  if (employee.row_version !== input.row_version) throw new HttpError(409, 'ROW_VERSION_CONFLICT', 'Stale row version');
  if (input.action === 'invite' || input.action === 'set-organization') dependencyUnavailable('MEMBERSHIP_SEATS');
  if (input.action === 'set-payroll') {
    await requirePermission(client, 'approve', 'payroll_result', employee.branch_id);
    dependencyUnavailable('PAYROLL_SETTINGS');
  }
  if (employee.status !== 'ONBOARDING') throw new HttpError(409, 'EMPLOYEE_IMMUTABLE', 'Employee is not editable');
  await assertPrivateAudit(client, 'employee', ['name']);
  const data = input.employee;
  const result = await client.query(`UPDATE app.employee SET employee_no=$3,name=$4,hired_on=$5::date,
    terminated_on=$6::date,updated_by=$7 WHERE company_id=$1 AND id=$2 RETURNING id,row_version,status`,
  [companyId, input.id, data.employee_no, data.name, data.hired_on, data.terminated_on ?? null, memberId]);
  return result.rows[0];
}
