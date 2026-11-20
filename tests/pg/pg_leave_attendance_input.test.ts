import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { BasisHistoryEntry } from '../../src/lib/hr/leaveAttendanceRate';
import { readEmployeeAttendance } from '../../src/server/hr/leave/attendanceInput';
import { readLeaveBalance } from '../../src/server/hr/leave/balance';
import { withCompanyWide } from '../../src/server/hr/leave/employees';
import { ATTENDANCE_BASIS_KEY, LEAVE_ACCRUAL_KEY } from '../../src/server/hr/leave/settings';
import {
  createLeaveEnv, destroyLeaveEnv, inRequest, seedBranch, seedLeaveEmployee, seedLegacyPolicy, seedSetting,
  seedStatutoryPolicies, type LeaveEnv, type RequestAs,
} from './fixtures/pg_leave_accrual_fixture';

const ON = '2000-01-01';
const AS_OF = '2025-06-20';
const HIRED = '2025-03-15';
const PUNCH: BasisHistoryEntry[] = [{ basis: 'PUNCH', from: '2020-01-01', at: '2020-01-01T00:00:00.000Z' }];
const fetcher = vi.fn(async (y: number) => ({
  success: true,
  holidays: [`${y}-01-01`, ...(y === 2025 ? ['2025-05-05', '2025-05-06', '2025-06-06'] : [])].map((date) => ({ date, isHoliday: true })),
}));

describe('PGR160 연차 판정 근태 입력(시행일 상수 그대로)', () => {
  let env: LeaveEnv;
  let branch2: string;
  let pol: { annual: string; monthly: string };
  let sick: string;
  let unpaid: string;
  const uuid = () => crypto.randomUUID();
  const asB = (): RequestAs => ({ companyId: env.seed.companyBId, user_id: env.seed.userBId });
  const policy = async (companyId: string, code: string) => {
    const id = uuid();
    await env.admin.query(`INSERT INTO app.leave_policy (id, company_id, code, name, accrual_rule, valid_from)
      VALUES ($1, $2, $3, $3, '{}', '2020-01-01')`, [id, companyId, code]);
    return id;
  };
  const leave = (employeeId: string, policyId: string, on: string, branchId = env.seed.branchAId) =>
    env.admin.query(`INSERT INTO app.leave_request (id, company_id, branch_id, document_no, employee_id, leave_policy_id,
      starts_on, ends_on, units, status) VALUES ($1, $2, $3, $4, $5, $6, $7, $7, 8, 'APPROVED')`,
    [uuid(), env.seed.companyAId, branchId, `LR-${uuid()}`, employeeId, policyId, on]);
  const event = (companyId: string, employeeId: string, type: string, at: string, correctionOf: string | null = null) =>
    env.admin.query(`INSERT INTO app.attendance_event (company_id, branch_id, employee_id, event_type, occurred_at, source,
      correction_of_id, idempotency_key) VALUES ($1, $2, $3, $4, $5, 'FIXTURE', $6, $7)`,
    [companyId, companyId === env.seed.companyAId ? env.seed.branchAId : null, employeeId, type, at, correctionOf, uuid()]);
  const balance = (employeeId: string, o: { eff?: string; as?: RequestAs } = {}) =>
    inRequest(env, (c) => readLeaveBalance(c, o.as?.companyId ?? env.seed.companyAId, employeeId, AS_OF, AS_OF,
      { effectiveFrom: o.eff, holidays: fetcher }), o.as);
  const direct = (companyId: string, employeeId: string, from: string, to: string, history = PUNCH, as?: RequestAs) =>
    inRequest(env, (c) => withCompanyWide(c, () => readEmployeeAttendance(c, companyId, employeeId, { from, to }, history, fetcher)), as);

  beforeAll(async () => {
    env = await createLeaveEnv();
    branch2 = await seedBranch(env, 'BR_LA2');
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'HIRE_DATE' }, '2020-01-01T00:00:00Z');
    pol = await seedStatutoryPolicies(env);
    sick = await policy(env.seed.companyAId, 'SICK_UNPAID');
    unpaid = await policy(env.seed.companyAId, 'UNPAID_LEAVE_OF_ABSENCE');
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'HIRE_DATE' }, '2020-01-01T00:00:00Z', { companyId: env.seed.companyBId });
    await seedSetting(env, ATTENDANCE_BASIS_KEY, { basis: 'PUNCH' }, '2020-01-01T00:00:00Z', { companyId: env.seed.companyBId });
    await seedStatutoryPolicies(env, env.seed.companyBId);
  });
  afterAll(async () => { await destroyLeaveEnv(env); });

  it('기본(시행일 상수)은 근태를 읽지 않고, 켜면 다른 지점 휴가까지 회사 전체에서 읽어 판정한다', async () => {
    const e = await seedLeaveEmployee(env, { hiredOn: HIRED });
    await leave(e, sick, '2025-04-02', branch2);
    fetcher.mockClear();
    expect((await balance(e)).monthly?.allocated_hours).toBe(24);
    expect(fetcher).not.toHaveBeenCalled();
    const on = await balance(e, { eff: ON, as: { branchId: env.seed.branchAId } });
    expect(on.monthly).toMatchObject({ allocated_hours: 16, period_start: HIRED, period_end: '2026-03-14' });
    expect(on.grants.map((g) => [g.grant_date, g.status])).toEqual([['2025-05-15', 'PROJECTED'], ['2025-06-15', 'PROJECTED']]);
    expect(on.mismatch).toBe(false);
    expect(fetcher.mock.calls.map((c) => c[0])).toEqual([2023, 2024, 2025]);
  });

  it('예외 기준 직접 읽기: 법정 정책 휴가는 출근, 모르는 코드는 출근 + 경고, 결근형과 제외형이 겹치면 제외, 출퇴근은 읽지 않는다', async () => {
    const e = await seedLeaveEmployee(env, { hiredOn: HIRED });
    await leave(e, pol.annual, '2025-05-07');
    await leave(e, await seedLegacyPolicy(env), '2025-05-08');
    await leave(e, sick, '2025-05-09');
    await leave(e, unpaid, '2025-05-09');
    await event(env.seed.companyAId, e, 'CLOCK_IN', '2025-05-12T09:00:00+09:00');
    const r = await direct(env.seed.companyAId, e, '2025-05-07', '2025-05-13', []);
    expect(r.input.days).toEqual({
      '2025-05-07': { scheduled: true, punched: false, leave: 'PRESENT' },
      '2025-05-08': { scheduled: true, punched: false, leave: 'PRESENT' },
      '2025-05-09': { scheduled: true, punched: false, leave: 'EXCLUDE' },
      '2025-05-10': { scheduled: false, punched: false, leave: null },
      '2025-05-11': { scheduled: false, punched: false, leave: null },
      '2025-05-12': { scheduled: true, punched: false, leave: null },
    });
    expect([r.input.firstPunchDate, r.flags]).toEqual([null, ['UNMAPPED_LEAVE_TYPE']]);
  });

  it('출퇴근 기준 회사는 출퇴근을 읽어 근무일을 정하고, 첫 기록 전 날은 출근으로 본다', async () => {
    const e = await seedLeaveEmployee(env, { hiredOn: HIRED, companyId: env.seed.companyBId });
    await event(env.seed.companyBId, e, 'CLOCK_IN', '2025-05-12T09:00:00+09:00');
    await event(env.seed.companyBId, e, 'CLOCK_OUT', '2025-05-12T18:00:00+09:00');
    expect((await balance(e, { eff: ON, as: asB() })).monthly?.allocated_hours).toBe(8);
    const r = await direct(env.seed.companyBId, e, '2025-05-12', '2025-05-14', PUNCH, asB());
    expect([r.input.firstPunchDate, r.input.days['2025-05-12'].punched, r.input.days['2025-05-13'].punched, r.flags])
      .toEqual(['2025-05-12', true, false, []]);
  });

  it('정정 사슬이 끊기면 DATA_ERROR 이고 모두 출근으로 본다', async () => {
    const e = await seedLeaveEmployee(env, { hiredOn: HIRED, companyId: env.seed.companyBId });
    await event(env.seed.companyBId, e, 'CORRECTION', '2025-05-12T09:00:00+09:00', crypto.randomUUID());
    const r = await direct(env.seed.companyBId, e, '2025-05-12', '2025-05-14', PUNCH, asB());
    expect([r.flags, r.input.firstPunchDate]).toEqual([['DATA_ERROR'], null]);
    expect((await balance(e, { eff: ON, as: asB() })).monthly?.allocated_hours).toBe(24);
  });

  it('근무 배정이 있는 기간은 배정일만 소정일이다 — 배정 없는 평일 병가는 결근이 아니다', async () => {
    const e = await seedLeaveEmployee(env, { hiredOn: HIRED });
    const pattern = uuid();
    await env.admin.query(`INSERT INTO app.shift_pattern (id, company_id, code, name, start_time, end_time, break_minutes)
      VALUES ($1, $2, $3, '판정 시험', '09:00', '18:00', 60)`, [pattern, env.seed.companyAId, `LA2-${pattern}`]);
    for (const day of ['2025-04-01', '2025-04-10']) {
      await env.admin.query(`INSERT INTO app.shift_assignment (id, company_id, branch_id, employee_id, shift_pattern_id, work_date)
        VALUES ($1, $2, $3, $4, $5, $6)`, [uuid(), env.seed.companyAId, env.seed.branchAId, e, pattern, day]);
    }
    await leave(e, sick, '2025-04-03');
    expect((await balance(e, { eff: ON })).monthly?.allocated_hours).toBe(24);
    await leave(e, sick, '2025-04-10');
    expect((await balance(e, { eff: ON })).monthly?.allocated_hours).toBe(16);
  });
});
