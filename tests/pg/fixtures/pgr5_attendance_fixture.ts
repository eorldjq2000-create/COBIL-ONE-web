import crypto from 'node:crypto';
import { Client } from 'pg';
import { migrate } from '../../../scripts/db/migrate.mjs';
import { setPool, closePool } from '../../../src/server/db/pool';
import { seedTestData, type SeedData } from './seed';
import { adminConfig, createTestToken, makeReq, setupAuthEnv } from './pgr3_0_fixture';

export interface AttendanceEnv {
  name: string;
  admin: Client;
  seed: SeedData;
  token: string;
  tokenB: string;
  deniedToken: string;
}

export async function createAttendanceEnv(): Promise<AttendanceEnv> {
  await setupAuthEnv();
  const name = `cobil_pgtest_attendance_${crypto.randomBytes(6).toString('hex')}`;
  const cluster = new Client({ ...adminConfig, database: 'postgres' });
  await cluster.connect();
  try {
    await cluster.query(`CREATE DATABASE ${name}`);
  } finally {
    await cluster.end();
  }
  const admin = new Client({ ...adminConfig, database: name });
  await admin.connect();
  try {
    await migrate({ database: name, pgConfig: adminConfig });
    const seed = await seedTestData(admin);
    setPool({ database: name });
    return {
      name, admin, seed,
      token: await createTestToken(seed.userAId),
      tokenB: await createTestToken(seed.userBId),
      deniedToken: await createTestToken(seed.userNoPermId),
    };
  } catch (error) {
    await destroyAttendanceEnv({ name, admin });
    throw error;
  }
}

export async function destroyAttendanceEnv(env?: Pick<AttendanceEnv, 'name' | 'admin'>) {
  await closePool();
  if (!env) return;
  await env.admin.end();
  const cluster = new Client({ ...adminConfig, database: 'postgres' });
  await cluster.connect();
  try {
    await cluster.query(`DROP DATABASE IF EXISTS ${env.name} WITH (FORCE)`);
  } finally {
    await cluster.end();
  }
}

export interface Scenario {
  employee: string;
  policy: string;
  shift: string;
  assignment: string;
  leave: string;
  date: string;
}

export async function seedScenario(env: AttendanceEnv, options: {
  date?: string; start?: string; end?: string; endDate?: string; breakMinutes?: number;
  companyId?: string; branchId?: string | null; noEvents?: boolean; units?: string;
} = {}): Promise<Scenario> {
  const id = () => crypto.randomUUID();
  const s: Scenario = { employee: id(), policy: id(), shift: id(), assignment: id(), leave: id(), date: options.date ?? '2026-03-02' };
  const companyId = options.companyId ?? env.seed.companyAId;
  const branchId = options.branchId === undefined ? env.seed.branchAId : options.branchId;
  const start = options.start ?? '09:00';
  const end = options.end ?? '18:00';
  const endDate = options.endDate ?? s.date;
  const c = env.admin;
  await c.query(`INSERT INTO app.employee (id, company_id, branch_id, employee_no, name, hired_on, status)
    VALUES ($1, $2, $3, $4, 'Attendance fixture', '2020-01-01', 'ACTIVE')`, [s.employee, companyId, branchId, s.employee]);
  await c.query(`INSERT INTO app.shift_pattern (id, company_id, code, name, start_time, end_time, break_minutes)
    VALUES ($1, $2, $3, 'Fixture shift', $4, $5, $6)`, [s.shift, companyId, s.shift, start, end, options.breakMinutes ?? 60]);
  await c.query(`INSERT INTO app.shift_assignment (id, company_id, branch_id, employee_id, shift_pattern_id, work_date)
    VALUES ($1, $2, $3, $4, $5, $6)`, [s.assignment, companyId, branchId, s.employee, s.shift, s.date]);
  if (!options.noEvents) {
    for (const [type, date, time] of [['CLOCK_IN', s.date, start], ['CLOCK_OUT', endDate, end]]) {
      await c.query(`INSERT INTO app.attendance_event
        (company_id, branch_id, employee_id, event_type, occurred_at, source, idempotency_key)
        VALUES ($1, $2, $3, $4, $5, 'FIXTURE', $6)`,
      [companyId, branchId, s.employee, type, `${date}T${time}:00+09:00`, id()]);
    }
  }
  await c.query(`INSERT INTO app.leave_policy (id, company_id, code, name, accrual_rule, valid_from)
    VALUES ($1, $2, $3, 'Fixture leave', '{}', '2020-01-01')`, [s.policy, companyId, s.policy]);
  await c.query(`INSERT INTO app.leave_request
    (id, company_id, branch_id, document_no, employee_id, leave_policy_id, starts_on, ends_on, units, status)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $7, $8, 'APPROVED')`,
  [s.leave, companyId, branchId, s.leave, s.employee, s.policy, s.date, options.units ?? '1.2500']);
  await c.query(`INSERT INTO app.leave_ledger
    (company_id, branch_id, employee_id, leave_policy_id, event_date, units, event_type, source_type, source_id, idempotency_key)
    VALUES ($1, $2, $3, $4, '2026-01-01', '10', 'ACCRUAL', 'POLICY', $5, $6)`,
  [companyId, branchId, s.employee, s.policy, s.policy, id()]);
  return s;
}

export function runRequest(env: AttendanceEnv, scenario: Scenario, key = crypto.randomUUID()) {
  return makeReq({
    method: 'POST', url: '/api/v2/engines/attendance/run', token: env.token,
    companyId: env.seed.companyAId, idemKey: key,
    body: { starts_on: scenario.date, ends_on: scenario.date, employee_id: scenario.employee },
  });
}

export async function storedDay(env: AttendanceEnv, scenario: Scenario) {
  const result = await env.admin.query(`SELECT * FROM app.attendance_day WHERE employee_id = $1`, [scenario.employee]);
  return result.rows;
}

export async function postedLeave(env: AttendanceEnv, scenario: Scenario) {
  const result = await env.admin.query(`SELECT * FROM app.leave_ledger WHERE source_type = 'LEAVE_REQUEST' AND source_id = $1`, [scenario.leave]);
  return result.rows;
}
