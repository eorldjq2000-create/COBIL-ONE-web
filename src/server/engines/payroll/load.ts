import type { RouteContext } from '@/server/http/types';
import type { Component, Attendance } from './calc';
import type { InsuranceProfile } from './calcInsurance';
import { conflict, missingRun, requirePayrollPermission } from './access';
import { formula, invalidInput, runInput, validateDate } from './schema';
import { assertContext, lockAttendance } from '@/server/hr/w4/schema';

export interface RunRow {
  id: string; company_id: string; branch_id: string | null; tax_unit_id: string | null;
  period_start: string; period_end: string; formula_version: string; input_snapshot: unknown;
  status: string; cancelled_at: unknown;
}
export interface EmployeeRow {
  id: string; branch_id: string | null; hired_on: string; terminated_on: string | null;
  status: string; row_version: string;
}
export interface ComponentRow extends Component {
  branch_id: string | null; valid_from: string; valid_to: string | null; row_version: string;
}
export interface ProfileRow extends InsuranceProfile {
  id: string; employee_id: string; branch_id: string | null;
  acquired_on: string | null; lost_on: string | null; row_version: string;
}
export interface AttendanceRow extends Attendance {
  id: string; employee_id: string; branch_id: string | null; work_date: string;
  status: string; scheduled_minutes: number; row_version: string;
}

export async function loadPayroll(ctx: RouteContext, runId: string) {
  assertContext(ctx);
  const { client, companyId, branchId } = ctx;
  await lockAttendance(client, companyId);
  const result = await client.query<RunRow>(
    `SELECT id, company_id, branch_id, tax_unit_id, period_start::text, period_end::text,
       formula_version, input_snapshot, status, cancelled_at
     FROM app.payroll_run WHERE company_id = $1 AND id = $2
       AND ($3::uuid IS NULL OR branch_id = $3) FOR UPDATE`,
    [companyId, runId, branchId ?? null]
  );
  const run = result.rows[0];
  if (!run) missingRun();
  await requirePayrollPermission(client, 'approve', run.branch_id);
  if (run.status !== 'DRAFT' || run.cancelled_at) conflict();
  validateDate(run.period_start);
  validateDate(run.period_end);
  if (run.period_start > run.period_end || run.period_start.slice(0, 7) !== run.period_end.slice(0, 7)
    || run.formula_version !== 'payroll-2026-v1') invalidInput();
  const parsed = runInput.safeParse(run.input_snapshot);
  if (!parsed.success) invalidInput();
  const input = parsed.data;
  const payDate = input.payment_date ?? run.period_end;
  validateDate(payDate);

  // SHARE locks prevent input phantoms and a concurrent month-close insert.
  // Existing row locks alone cannot protect an absent attendance/profile row.
  await client.query(`LOCK TABLE app.module_closing_lock, app.employee, app.pay_component,
    app.insurance_profile, app.attendance_day IN SHARE MODE`);
  const closing = await client.query(
    `SELECT id FROM app.module_closing_lock WHERE company_id = $1 AND module_type = 'PAYROLL'
     AND lock_year_month = $2::date AND is_locked = true`,
    [companyId, `${run.period_end.slice(0, 7)}-01`]
  );
  if (closing.rows.length) conflict();
  const existing = await client.query(`SELECT id FROM app.payroll_result WHERE company_id = $1 AND payroll_run_id = $2`, [companyId, runId]);
  if (existing.rows.length) conflict();

  const employees = (await client.query<EmployeeRow>(
    `SELECT id, branch_id, hired_on::text, terminated_on::text, status, row_version::text
     FROM app.employee WHERE company_id = $1 AND id = ANY($2::uuid[])
       AND ($3::uuid IS NULL OR branch_id = $3) AND cancelled_at IS NULL
       AND hired_on <= $4::date AND (terminated_on IS NULL OR terminated_on >= $5::date)
       AND status IN ('ACTIVE', 'LEAVE', 'TERMINATED') ORDER BY id FOR UPDATE`,
    [companyId, input.employee_ids, run.branch_id, run.period_end, run.period_start]
  )).rows;
  if (employees.length !== input.employee_ids.length) invalidInput();
  for (const employee of employees) await requirePayrollPermission(client, 'approve', employee.branch_id);
  const components = (await client.query<ComponentRow>(
    `SELECT id, branch_id, code, component_type, taxable, formula,
       valid_from::text, valid_to::text, row_version::text FROM app.pay_component
     WHERE company_id = $1 AND cancelled_at IS NULL AND valid_from <= $2::date
       AND (valid_to IS NULL OR valid_to >= $2::date)
       AND (formula->>'employee_id' IS NULL OR lower(formula->>'employee_id') = ANY($3::text[]))
     ORDER BY id FOR SHARE`, [companyId, run.period_end, input.employee_ids]
  )).rows;
  const profiles = (await client.query<ProfileRow>(
    `SELECT id, branch_id, employee_id, insurance_type, monthly_compensation_krw::text,
       industrial_rate_ppm, acquired_on::text, lost_on::text, row_version::text
     FROM app.insurance_profile WHERE company_id = $1 AND employee_id = ANY($2::uuid[])
       AND cancelled_at IS NULL AND status = 'ACTIVE'
       AND (acquired_on IS NULL OR acquired_on <= $3::date)
       AND (lost_on IS NULL OR lost_on > $3::date) ORDER BY id FOR SHARE`,
    [companyId, input.employee_ids, run.period_end]
  )).rows;
  const attendance = (await client.query<AttendanceRow>(
    `SELECT id, branch_id, employee_id, work_date::text, status, scheduled_minutes,
       worked_minutes, overtime_minutes, row_version::text FROM app.attendance_day
     WHERE company_id = $1 AND employee_id = ANY($2::uuid[]) AND cancelled_at IS NULL
       AND work_date BETWEEN $3::date AND $4::date ORDER BY id FOR SHARE`,
    [companyId, input.employee_ids, run.period_start, run.period_end]
  )).rows;
  for (const component of components) {
    if (!formula.safeParse(component.formula).success) invalidInput();
  }
  return { run, input, payDate, employees, components, profiles, attendance };
}
