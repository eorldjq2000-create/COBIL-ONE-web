import crypto from 'node:crypto';
import type { PoolClient } from 'pg';
import { withRequest } from '../../../src/server/db/withRequest';
import { STATUTORY_POLICY_VALID_FROM, statutoryRule, type StatutoryAccrual } from '../../../src/server/hr/leave/settings';
import { createAttendanceEnv, destroyAttendanceEnv, type AttendanceEnv } from './pgr5_attendance_fixture';

export type LeaveEnv = AttendanceEnv;
export const createLeaveEnv = createAttendanceEnv;
export const destroyLeaveEnv = destroyAttendanceEnv;

const uuid = () => crypto.randomUUID();
const cancelCols = (env: LeaveEnv, cancelled?: boolean) =>
  (cancelled ? [new Date().toISOString(), env.seed.memberAId, '시험 취소'] : [null, null, null]);

export interface RequestAs { companyId?: string; user_id?: string; branchId?: string | null }

export function inRequest<T>(env: LeaveEnv, fn: (c: PoolClient) => Promise<T>, o: RequestAs = {}): Promise<T> {
  return withRequest({ user_id: o.user_id ?? env.seed.userAId, companyId: o.companyId ?? env.seed.companyAId, branchId: o.branchId ?? null }, fn);
}

export async function seedBranch(env: LeaveEnv, code: string): Promise<string> {
  const id = uuid();
  await env.admin.query(`INSERT INTO app.branch (id, company_id, tax_unit_id, code, name) VALUES ($1, $2, $3, $4, $5)`,
    [id, env.seed.companyAId, env.seed.taxUnitAId, code, code]);
  return id;
}

export async function seedLeaveEmployee(env: LeaveEnv, o: {
  hiredOn: string; status?: string; branchId?: string | null; terminatedOn?: string | null;
  memberId?: string | null; companyId?: string; cancelled?: boolean;
}): Promise<string> {
  const id = uuid();
  const companyId = o.companyId ?? env.seed.companyAId;
  const defaultBranch = o.companyId ? null : env.seed.branchAId;
  await env.admin.query(`INSERT INTO app.employee (id, company_id, branch_id, employee_no, name, hired_on, terminated_on, status,
      member_id, cancelled_at, cancelled_by, cancel_reason) VALUES ($1, $2, $3, $4, '연차 시험', $5, $6, $7, $8, $9, $10, $11)`,
  [id, companyId, o.branchId === undefined ? defaultBranch : o.branchId, id, o.hiredOn, o.terminatedOn ?? null,
    o.status ?? 'ACTIVE', o.memberId ?? null, ...cancelCols(env, o.cancelled)]);
  return id;
}

export async function seedContract(env: LeaveEnv, employeeId: string, o: {
  startsOn: string; endsOn?: string | null; cancelled?: boolean; companyId?: string; branchId?: string | null;
}): Promise<string> {
  const id = uuid();
  await env.admin.query(`INSERT INTO app.employment_contract (id, company_id, branch_id, employee_id, starts_on, ends_on, contract_type,
      cancelled_at, cancelled_by, cancel_reason) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
  [id, o.companyId ?? env.seed.companyAId, o.branchId ?? null, employeeId, o.startsOn, o.endsOn ?? null,
    o.endsOn ? 'FIXED_TERM' : 'PERMANENT', ...cancelCols(env, o.cancelled)]);
  return id;
}

async function insertPolicy(env: LeaveEnv, companyId: string, code: string, name: string, rule: unknown, validFrom: string) {
  const id = uuid();
  await env.admin.query(`INSERT INTO app.leave_policy (id, company_id, branch_id, code, name, accrual_rule, valid_from, valid_to)
    VALUES ($1, $2, NULL, $3, $4, $5::jsonb, $6, NULL)`, [id, companyId, code, name, JSON.stringify(rule), validFrom]);
  return id;
}

export async function seedStatutoryPolicies(env: LeaveEnv, companyId = env.seed.companyAId) {
  const one = (accrual: StatutoryAccrual, name: string) =>
    insertPolicy(env, companyId, accrual, name, statutoryRule(accrual), STATUTORY_POLICY_VALID_FROM);
  return { annual: await one('STATUTORY_ANNUAL', '연차'), monthly: await one('STATUTORY_MONTHLY', '월차') };
}

export function seedLegacyPolicy(env: LeaveEnv, companyId = env.seed.companyAId) {
  return insertPolicy(env, companyId, `LEGACY_${uuid()}`, '경조사', {}, '2020-01-01');
}

export async function seedSetting(env: LeaveEnv, key: string, value: unknown, effectiveFrom: string,
  o: { companyId?: string; cancelled?: boolean } = {}): Promise<string> {
  const id = uuid();
  await env.admin.query(`INSERT INTO app.company_setting (id, company_id, setting_key, value, effective_from,
      cancelled_at, cancelled_by, cancel_reason) VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8)`,
  [id, o.companyId ?? env.seed.companyAId, key, JSON.stringify(value), effectiveFrom, ...cancelCols(env, o.cancelled)]);
  return id;
}

export async function seedLedger(env: LeaveEnv, o: {
  employeeId: string; policyId: string; eventType: 'ACCRUAL' | 'USE'; units: string; eventDate: string;
  branchId?: string | null; sourceType?: string; sourceId?: string; reversalOfId?: string | null; companyId?: string;
}): Promise<string> {
  const r = await env.admin.query(`INSERT INTO app.leave_ledger (company_id, branch_id, employee_id, leave_policy_id, event_date, units,
      event_type, source_type, source_id, reversal_of_id, idempotency_key) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
  [o.companyId ?? env.seed.companyAId, o.branchId === undefined ? env.seed.branchAId : o.branchId, o.employeeId, o.policyId,
    o.eventDate, o.units, o.eventType, o.sourceType ?? 'FIXTURE', o.sourceId ?? uuid(), o.reversalOfId ?? null, uuid()]);
  return r.rows[0].id as string;
}
