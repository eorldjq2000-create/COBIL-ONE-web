import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST } from '../../src/app/api/v2/cron/leave-accrual/route';
import { runLeaveAccrual, writeCompanyAccruals } from '../../src/server/hr/leave/accrual';
import { employeeGrants, grantHours } from '../../src/server/hr/leave/grants';
import { LEAVE_ACCRUAL_KEY } from '../../src/server/hr/leave/settings';
import {
  createLeaveEnv, destroyLeaveEnv, inRequest, seedContract, seedLeaveEmployee, seedSetting, seedStatutoryPolicies, type LeaveEnv,
} from './fixtures/pg_leave_accrual_fixture';

const ON = '2000-01-01'; // 판정이 켜진 경우 — 시험에서만 effectiveFrom 인자로 넣는다
const KEYS = ['companies', 'errors', 'expired_active', 'mismatched', 'skipped', 'skipped_attendance_off', 'written'];

describe('PGR154 연차 발생 크론', () => {
  let env: LeaveEnv;
  let pol: { annual: string; monthly: string };
  let emp1: string;
  beforeAll(async () => {
    env = await createLeaveEnv();
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'HIRE_DATE' }, '2020-01-01T00:00:00Z');
    pol = await seedStatutoryPolicies(env);
    await env.admin.query('INSERT INTO app.leave_accrual_route (company_id, actor_member_id) VALUES ($1, $2)',
      [env.seed.companyAId, env.seed.memberAId]);
    emp1 = await seedLeaveEmployee(env, { hiredOn: '2025-03-15' });
  });
  afterAll(async () => { await destroyLeaveEnv(env); });

  const asB = () => ({ companyId: env.seed.companyBId, user_id: env.seed.userBId });
  const runA = (today: string, eff?: string) => inRequest(env, (c) => writeCompanyAccruals(c, env.seed.companyAId, today, { effectiveFrom: eff }));
  const ledger = async (employeeId: string) => (await env.admin.query(
    `SELECT l.leave_policy_id, l.units::text AS units, to_char(l.event_date, 'YYYY-MM-DD') AS event_date, l.branch_id,
       l.source_type, l.source_id, l.idempotency_key, c.basis, c.granted_hours
     FROM app.leave_ledger l LEFT JOIN app.leave_entitlement_check c ON c.id = l.source_id
     WHERE l.employee_id = $1 AND l.event_type = 'ACCRUAL' ORDER BY l.event_date, l.leave_policy_id`, [employeeId])).rows;
  const total = async () => (await env.admin.query(`SELECT (SELECT count(*) FROM app.leave_ledger)::int
    + (SELECT count(*) FROM app.leave_entitlement_check)::int AS n`)).rows[0].n as number;

  it('판정이 꺼진 동안(기본 시행일)은 회사를 건너뛰고 skipped_attendance_off, 쓰기 0건', async () => {
    expect(await runA('2025-06-20')).toEqual({ kind: 'SKIPPED_ATTENDANCE_OFF', written: 0, mismatched: 0, expired_active: 0 });
    expect(await runLeaveAccrual('2025-06-20')).toEqual({
      companies: 1, written: 0, mismatched: 0, skipped: 0, skipped_attendance_off: 1, expired_active: 0, errors: 0 });
    expect(await total()).toBe(0);
  });

  it('HIRE_DATE 입사 3개월 → 월차 ACCRUAL 3행(각 +8), 두 번 돌려도 3행', async () => {
    expect(await runA('2025-06-20', ON)).toEqual({ kind: 'DONE', written: 3, mismatched: 0, expired_active: 0 });
    expect(await runA('2025-06-20', ON)).toEqual({ kind: 'DONE', written: 0, mismatched: 0, expired_active: 0 });
    const rows = await ledger(emp1);
    expect(rows.map((r) => [r.event_date, r.units, r.leave_policy_id])).toEqual([
      ['2025-04-15', '8.0000', pol.monthly], ['2025-05-15', '8.0000', pol.monthly], ['2025-06-15', '8.0000', pol.monthly]]);
    for (const r of rows) {
      expect(r).toMatchObject({ branch_id: env.seed.branchAId, source_type: 'ENTITLEMENT_CHECK', basis: 'MONTHLY_ACCRUAL', granted_hours: 8 });
      expect(r.idempotency_key).toBe(`accrual:${r.source_id}`);
    }
  });

  it('1주년 전날까지 월차 11행, 1주년 당일 연차 +120 1행·월차 그대로', async () => {
    await runA('2026-03-14', ON);
    expect((await ledger(emp1)).filter((r) => r.leave_policy_id === pol.monthly)).toHaveLength(11);
    await runA('2026-03-15', ON);
    const rows = await ledger(emp1);
    expect(rows.filter((r) => r.leave_policy_id === pol.monthly)).toHaveLength(11);
    expect(rows.filter((r) => r.leave_policy_id === pol.annual).map((r) => [r.event_date, r.units, r.basis]))
      .toEqual([['2026-03-15', '120.0000', 'ANNIVERSARY']]);
  });

  it('FISCAL_JAN1: 7/1 입사는 다음 해 1/1 에 비례 연차 64시간 1행 + 월차 6행, 지점 없는 직원은 branch null', async () => {
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'FISCAL_JAN1' }, '2020-01-01T00:00:00Z', { companyId: env.seed.companyBId });
    const polB = await seedStatutoryPolicies(env, env.seed.companyBId);
    const e = await seedLeaveEmployee(env, { hiredOn: '2025-07-01', companyId: env.seed.companyBId });
    expect(await inRequest(env, (c) => writeCompanyAccruals(c, env.seed.companyBId, '2026-01-01', { effectiveFrom: ON }), asB()))
      .toEqual({ kind: 'DONE', written: 7, mismatched: 0, expired_active: 0 });
    const rows = await ledger(e);
    expect(rows.filter((r) => r.leave_policy_id === polB.monthly)).toHaveLength(6);
    expect(rows.filter((r) => r.leave_policy_id === polB.annual).map((r) => [r.event_date, r.units, r.basis]))
      .toEqual([['2026-01-01', '64.0000', 'FISCAL_PRORATED']]);
    expect(rows.every((r) => r.branch_id === null)).toBe(true);
  });

  it('ONBOARDING·TERMINATED·취소 직원 0행, LEAVE 직원은 쓴다, 지난 기간은 채우지 않고 지금 기간 부여만 쓴다', async () => {
    const skip = [
      await seedLeaveEmployee(env, { hiredOn: '2025-03-15', status: 'ONBOARDING' }),
      await seedLeaveEmployee(env, { hiredOn: '2025-03-15', status: 'TERMINATED' }),
      await seedLeaveEmployee(env, { hiredOn: '2025-03-15', cancelled: true }),
    ];
    const onLeave = await seedLeaveEmployee(env, { hiredOn: '2025-03-15', status: 'LEAVE' });
    const old = await seedLeaveEmployee(env, { hiredOn: '2020-01-10' });
    await runA('2025-06-20', ON);
    for (const id of skip) expect(await ledger(id)).toEqual([]);
    expect(await ledger(onLeave)).toHaveLength(3);
    const expected = employeeGrants({ hired_on: '2020-01-10', last_day: null }, 'HIRE_DATE', '2025-06-20');
    expect(expected).toHaveLength(1);
    expect((await ledger(old)).map((r) => [r.event_date, Number(r.units)])).toEqual([[expected[0].grantDate, grantHours(expected[0])]]);
  });

  it('1년 계약(ends_on = 1주년 전날)은 1주년에 0행·expired_active 1, 갱신 계약을 넣으면 다음 실행에 연차 1행', async () => {
    const e = await seedLeaveEmployee(env, { hiredOn: '2024-02-01' });
    await seedContract(env, e, { startsOn: '2024-02-01', endsOn: '2025-01-31' });
    await runA('2025-01-31', ON);
    expect(await ledger(e)).toHaveLength(11);
    expect(await runA('2025-02-01', ON)).toEqual({ kind: 'DONE', written: 0, mismatched: 0, expired_active: 1 });
    expect(await ledger(e)).toHaveLength(11);
    await seedContract(env, e, { startsOn: '2025-02-01', endsOn: '2026-01-31' });
    expect(await runA('2025-02-02', ON)).toMatchObject({ kind: 'DONE', expired_active: 0 });
    expect((await ledger(e)).filter((r) => r.basis === 'ANNIVERSARY').map((r) => [r.event_date, r.units]))
      .toEqual([['2025-02-01', '120.0000']]);
  });

  it('저장된 부여 시간이 계산과 다르면 쓰지 않고 mismatched 1, 저장값 그대로', async () => {
    const e = await seedLeaveEmployee(env, { hiredOn: '2025-08-10' });
    await env.admin.query(`INSERT INTO app.leave_entitlement_check (company_id, branch_id, employee_id, leave_policy_id, basis,
      grant_date, expire_date, granted_hours) VALUES ($1, $2, $3, $4, 'MONTHLY_ACCRUAL', '2025-09-10', '2026-08-09', 4)`,
    [env.seed.companyAId, env.seed.branchAId, e, pol.monthly]);
    expect(await runA('2025-09-10', ON)).toMatchObject({ kind: 'DONE', mismatched: 1 });
    expect(await ledger(e)).toEqual([]);
    expect((await env.admin.query('SELECT granted_hours FROM app.leave_entitlement_check WHERE employee_id = $1', [e])).rows)
      .toEqual([{ granted_hours: 4 }]);
  });

  it('OFF 회사는 SKIPPED·쓰기 0', async () => {
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'OFF' }, '2021-01-01T00:00:00Z', { companyId: env.seed.companyBId });
    const before = await total();
    expect(await inRequest(env, (c) => writeCompanyAccruals(c, env.seed.companyBId, '2026-02-01', { effectiveFrom: ON }), asB()))
      .toEqual({ kind: 'SKIPPED', written: 0, mismatched: 0, expired_active: 0 });
    expect(await total()).toBe(before);
  });

  it('실행 계정 멤버십이 없는 회사는 errors 1, 다른 회사는 그대로 돈다', async () => {
    await env.admin.query('INSERT INTO app.leave_accrual_route (company_id, actor_member_id) VALUES ($1, $2)',
      [env.seed.companyBId, crypto.randomUUID()]);
    const e = await seedLeaveEmployee(env, { hiredOn: '2026-01-05' });
    const s = await runLeaveAccrual('2026-02-05', { effectiveFrom: ON });
    expect(Object.keys(s).sort()).toEqual(KEYS);
    expect(s).toMatchObject({ companies: 2, errors: 1, skipped_attendance_off: 0 });
    expect(await ledger(e)).toHaveLength(1);
    expect(await runLeaveAccrual('2026-02-05')).toMatchObject({ companies: 2, errors: 1, skipped_attendance_off: 1, written: 0 });
  });

  it('cron 라우트: 비밀이 없거나 틀리면 401·쓰기 0, 맞으면 200 요약(운영 상수로는 쓰기 0)', async () => {
    const saved = process.env.CRON_SECRET;
    process.env.CRON_SECRET = 'pgr154-secret';
    try {
      const before = await total();
      const call = (h?: string) => POST(new Request('http://localhost/api/v2/cron/leave-accrual',
        { method: 'POST', headers: h ? { 'x-cron-secret': h } : {} }));
      expect((await call()).status).toBe(401);
      expect((await call('wrong-secret!')).status).toBe(401);
      expect(await total()).toBe(before);
      const ok = await call('pgr154-secret');
      expect(ok.status).toBe(200);
      expect(Object.keys(await ok.json()).sort()).toEqual(KEYS);
      expect(await total()).toBe(before);
    } finally {
      if (saved === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = saved;
    }
  });

  it('설정에 started_on 이 있으면 인자 없이도 그 날부터 판정한다(SKIPPED_ATTENDANCE_OFF 아님)', async () => {
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'HIRE_DATE', started_on: ON }, '2024-01-01T00:00:00Z');
    expect((await runA('2025-06-20')).kind).toBe('DONE');
  });
});
