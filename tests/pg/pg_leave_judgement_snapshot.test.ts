import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { writeCompanyAccruals } from '../../src/server/hr/leave/accrual';
import type { HolidayFetcher } from '../../src/server/hr/leave/attendanceInput';
import { readLeaveBalance } from '../../src/server/hr/leave/balance';
import { ATTENDANCE_BASIS_KEY, LEAVE_ACCRUAL_KEY } from '../../src/server/hr/leave/settings';
import {
  createLeaveEnv, destroyLeaveEnv, inRequest, seedLeaveEmployee, seedSetting, seedStatutoryPolicies, type LeaveEnv,
} from './fixtures/pg_leave_accrual_fixture';

const ON = '2000-01-01';
const HIRED = '2025-03-15';
const GRANT = '2025-04-15';
const okFetcher = vi.fn(async (y: number) => ({ success: true, holidays: [{ date: `${y}-01-01`, isHoliday: true }] }));
const failFetcher = vi.fn(async () => ({ success: false, holidays: [] }));
const DONE = (written: number) => ({ kind: 'DONE', written, mismatched: 0, expired_active: 0 });

describe('PGR161 연차 판정 스냅샷 — 시험 순서를 바꾸지 않는다(실행마다 회사 A 직원 전부를 다시 돈다)', () => {
  let env: LeaveEnv;
  let sick: string;
  beforeAll(async () => {
    env = await createLeaveEnv();
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'HIRE_DATE' }, '2020-01-01T00:00:00Z');
    await seedStatutoryPolicies(env);
    sick = crypto.randomUUID();
    await env.admin.query(`INSERT INTO app.leave_policy (id, company_id, code, name, accrual_rule, valid_from)
      VALUES ($1, $2, 'SICK_UNPAID', '병가 (무급)', '{}', '2020-01-01')`, [sick, env.seed.companyAId]);
  });
  afterAll(async () => { await destroyLeaveEnv(env); });

  const runA = (today: string, eff = ON, holidays: HolidayFetcher = okFetcher) =>
    inRequest(env, (c) => writeCompanyAccruals(c, env.seed.companyAId, today, { effectiveFrom: eff, holidays }));
  const emp = () => seedLeaveEmployee(env, { hiredOn: HIRED });
  const leave = async (employeeId: string, on: string, status = 'APPROVED') => (await env.admin.query(
    `INSERT INTO app.leave_request (id, company_id, branch_id, document_no, employee_id, leave_policy_id, starts_on, ends_on, units, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $7, 8, $8) RETURNING id`,
    [crypto.randomUUID(), env.seed.companyAId, env.seed.branchAId, `LR-${crypto.randomUUID()}`, employeeId, sick, on, status])).rows[0].id as string;
  const check = async (employeeId: string) => (await env.admin.query(`SELECT id, basis, granted_hours, status, reason,
      to_char(period_start, 'YYYY-MM-DD') AS period_start, scheduled_days, excluded_days, attended_days, perfect_months,
      absent_dates::text[] AS absent_dates, flags, to_char(effective_from, 'YYYY-MM-DD') AS effective_from
    FROM app.leave_entitlement_check WHERE employee_id = $1 AND grant_date = $2 AND cancelled_at IS NULL`, [employeeId, GRANT])).rows[0];
  const accruals = async (employeeId: string) => (await env.admin.query(`SELECT units::text AS units, idempotency_key, source_id
    FROM app.leave_ledger WHERE employee_id = $1 AND event_type = 'ACCRUAL' ORDER BY id`, [employeeId])).rows;

  it('시행일 전 부여는 근태를 읽지 않고 판정 열 없이 FINAL 로 쓴다', async () => {
    const e = await emp();
    okFetcher.mockClear();
    expect(await runA('2025-04-16', '2025-05-01')).toEqual(DONE(1));
    expect(okFetcher).not.toHaveBeenCalled();
    expect(await check(e)).toMatchObject({ basis: 'MONTHLY_ACCRUAL', granted_hours: 8, status: 'FINAL', reason: null, period_start: null,
      scheduled_days: null, excluded_days: null, attended_days: null, perfect_months: null, absent_dates: [], flags: [],
      effective_from: '2025-05-01' });
  });

  it('판정한 부여는 부여일 당일 PROVISIONAL 과 ACCRUAL 1행, 다음 날 FINAL 로 올리고 차이가 없으면 ACCRUAL 을 더하지 않는다. FINAL 은 못 바꾼다', async () => {
    const e = await emp();
    okFetcher.mockClear();
    expect(await runA(GRANT)).toEqual(DONE(1));
    expect(okFetcher.mock.calls.map((c) => c[0])).toEqual([2023, 2024, 2025]);
    const first = await check(e);
    expect(first).toMatchObject({ granted_hours: 8, status: 'PROVISIONAL', reason: null, period_start: HIRED, scheduled_days: 21,
      excluded_days: 0, attended_days: 21, perfect_months: 1, absent_dates: [], flags: [] });
    expect(await runA('2025-04-16')).toEqual(DONE(0));
    expect((await check(e)).status).toBe('FINAL');
    expect(await accruals(e)).toEqual([{ units: '8.0000', idempotency_key: `accrual:${first.id}`, source_id: first.id }]);
    await expect(env.admin.query('UPDATE app.leave_entitlement_check SET granted_hours = 16 WHERE id = $1', [first.id]))
      .rejects.toMatchObject({ code: '23514', message: 'FINAL_ENTITLEMENT_IMMUTABLE' });
  });

  it('판정 기간에 무급 병가 하루가 있으면 0시간·MONTH_NOT_PERFECT 로 FINAL, ACCRUAL 은 쓰지 않는다', async () => {
    const e = await emp();
    await leave(e, '2025-04-02');
    expect(await runA('2025-04-16')).toEqual(DONE(0));
    expect(await check(e)).toMatchObject({ basis: 'MONTHLY_ACCRUAL', granted_hours: 0, status: 'FINAL', reason: 'MONTH_NOT_PERFECT',
      scheduled_days: 21, attended_days: 20, perfect_months: 0, absent_dates: ['2025-04-02'], flags: [] });
    expect(await accruals(e)).toEqual([]);
  });

  it('공휴일 조회가 실패하면 PROVISIONAL·HOLIDAYS_UNAVAILABLE, 휴가가 취소된 뒤 다음 실행에 FINAL 8시간과 차이 ACCRUAL 1행', async () => {
    const e = await emp();
    const req = await leave(e, '2025-04-03');
    expect(await runA('2025-04-16', ON, failFetcher)).toEqual(DONE(0));
    const first = await check(e);
    expect(first).toMatchObject({ granted_hours: 0, status: 'PROVISIONAL', reason: 'MONTH_NOT_PERFECT', flags: ['HOLIDAYS_UNAVAILABLE'] });
    await env.admin.query(`UPDATE app.leave_request SET cancelled_at = clock_timestamp(), cancelled_by = $2, cancel_reason = '시험 취소'
      WHERE id = $1`, [req, env.seed.memberAId]);
    expect(await runA('2025-04-17')).toEqual(DONE(1));
    expect(await check(e)).toMatchObject({ id: first.id, granted_hours: 8, status: 'FINAL', reason: null, flags: [] });
    expect(await accruals(e)).toEqual([{ units: '8.0000', idempotency_key: `accrual-final:${first.id}`, source_id: first.id }]);
  });

  it('PROVISIONAL 8시간이 승인 휴가로 0 이 되면 FINAL 로 올리며 -8 ACCRUAL 을 더하고, 잔여는 0·FINAL·사유를 보여 준다', async () => {
    const e = await emp();
    expect(await runA('2025-04-16', ON, failFetcher)).toEqual(DONE(1));
    const first = await check(e);
    expect(first).toMatchObject({ granted_hours: 8, status: 'PROVISIONAL', flags: ['HOLIDAYS_UNAVAILABLE'] });
    await leave(e, '2025-04-03');
    expect(await runA('2025-04-17')).toEqual(DONE(1));
    expect(await check(e)).toMatchObject({ granted_hours: 0, status: 'FINAL', reason: 'MONTH_NOT_PERFECT' });
    expect((await accruals(e)).map((r) => [r.units, r.idempotency_key]))
      .toEqual([['8.0000', `accrual:${first.id}`], ['-8.0000', `accrual-final:${first.id}`]]);
    const b = await inRequest(env, (c) => readLeaveBalance(c, env.seed.companyAId, e, '2025-04-17', '2025-04-17',
      { effectiveFrom: ON, holidays: okFetcher }));
    expect(b.monthly?.allocated_hours).toBe(0);
    expect(b.grants).toEqual([{ bucket: 'MONTHLY', grant_date: GRANT, expire_date: '2026-03-14', hours: 0, basis: 'MONTHLY_ACCRUAL',
      status: 'FINAL', reason: 'MONTH_NOT_PERFECT', mismatch: false }]);
    expect(b.mismatch).toBe(false);
  });

  it('판정 기간과 겹치는 승인 대기 휴가가 있으면 PENDING_LEAVE 로 PROVISIONAL 이다(부여는 막지 않는다)', async () => {
    const e = await emp();
    await leave(e, '2025-04-03', 'SUBMITTED');
    expect(await runA('2025-04-16')).toEqual(DONE(1));
    expect(await check(e)).toMatchObject({ granted_hours: 8, status: 'PROVISIONAL', flags: ['PENDING_LEAVE'] });
  });

  it('출퇴근 기준 회사의 정정 사슬이 끊기면 DATA_ERROR·UNVERIFIED 로 PROVISIONAL 이고 모두 출근으로 보아 8시간이다', async () => {
    const B = env.seed.companyBId;
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'HIRE_DATE' }, '2020-01-01T00:00:00Z', { companyId: B });
    await seedSetting(env, ATTENDANCE_BASIS_KEY, { basis: 'PUNCH' }, '2020-01-01T00:00:00Z', { companyId: B });
    await seedStatutoryPolicies(env, B);
    const e = await seedLeaveEmployee(env, { hiredOn: HIRED, companyId: B });
    await env.admin.query(`INSERT INTO app.attendance_event (company_id, branch_id, employee_id, event_type, occurred_at, source,
      correction_of_id, idempotency_key) VALUES ($1, NULL, $2, 'CORRECTION', '2025-04-01T09:00:00+09:00', 'FIXTURE', $3, $4)`,
    [B, e, crypto.randomUUID(), crypto.randomUUID()]);
    expect(await inRequest(env, (c) => writeCompanyAccruals(c, B, '2025-04-16', { effectiveFrom: ON, holidays: okFetcher }),
      { companyId: B, user_id: env.seed.userBId })).toEqual(DONE(1));
    expect(await check(e)).toMatchObject({ granted_hours: 8, status: 'PROVISIONAL', flags: ['DATA_ERROR', 'UNVERIFIED'] });
  });
});
