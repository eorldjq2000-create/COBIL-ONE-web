import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readLeaveEmployees, withCompanyWide } from '../../src/server/hr/leave/employees';
import { ATTENDANCE_BASIS_KEY, LEAVE_ACCRUAL_KEY, readLeaveSettings } from '../../src/server/hr/leave/settings';
import {
  createLeaveEnv, destroyLeaveEnv, inRequest, seedBranch, seedContract, seedLeaveEmployee, seedLedger, seedLegacyPolicy,
  seedSetting, seedStatutoryPolicies, type LeaveEnv,
} from './fixtures/pg_leave_accrual_fixture';

describe('PGR153 연차 읽기 모듈', () => {
  let env: LeaveEnv;
  let branch2: string;
  beforeAll(async () => { env = await createLeaveEnv(); branch2 = await seedBranch(env, 'BR_A2'); });
  afterAll(async () => { await destroyLeaveEnv(env); });

  const asB = () => ({ companyId: env.seed.companyBId, user_id: env.seed.userBId });
  const one = async (employeeId: string) =>
    (await inRequest(env, (c) => readLeaveEmployees(c, env.seed.companyAId, { employeeId })))[0];

  it('last_day: 최신 계약 ends_on, 최신이 무기면 null, 계약 없으면 terminated_on, 취소 계약은 무시', async () => {
    const a = await seedLeaveEmployee(env, { hiredOn: '2025-03-15', terminatedOn: '2027-01-31' });
    await seedContract(env, a, { startsOn: '2025-03-15', endsOn: '2026-03-14' });
    await seedContract(env, a, { startsOn: '2026-03-15', endsOn: '2027-03-14' });
    expect(await one(a)).toMatchObject({ hired_on: '2025-03-15', last_day: '2027-03-14', last_day_source: 'CONTRACT' });
    const b = await seedLeaveEmployee(env, { hiredOn: '2025-03-15', terminatedOn: '2027-01-31' });
    await seedContract(env, b, { startsOn: '2025-03-15', endsOn: '2026-03-14' });
    await seedContract(env, b, { startsOn: '2026-03-15' });
    expect(await one(b)).toMatchObject({ last_day: null, last_day_source: null });
    const c = await seedLeaveEmployee(env, { hiredOn: '2025-03-15', terminatedOn: '2026-01-31' });
    expect(await one(c)).toMatchObject({ terminated_on: '2026-01-31', last_day: '2026-01-31', last_day_source: 'TERMINATED_ON' });
    const d = await seedLeaveEmployee(env, { hiredOn: '2025-03-15' });
    expect(await one(d)).toMatchObject({ terminated_on: null, last_day: null, last_day_source: null });
    const e = await seedLeaveEmployee(env, { hiredOn: '2025-03-15' });
    await seedContract(env, e, { startsOn: '2025-03-15', endsOn: '2026-03-14' });
    await seedContract(env, e, { startsOn: '2026-03-15', endsOn: '2026-06-30', cancelled: true });
    expect(await one(e)).toMatchObject({ last_day: '2026-03-14', last_day_source: 'CONTRACT' });
    const f = await seedLeaveEmployee(env, { hiredOn: '2025-03-15', terminatedOn: '2026-02-28' });
    await seedContract(env, f, { startsOn: '2025-03-15', endsOn: '2026-12-31', cancelled: true });
    expect(await one(f)).toMatchObject({ last_day: '2026-02-28', last_day_source: 'TERMINATED_ON' });
  });

  it('statuses 로 거르고, 취소 직원은 빠지고, hired_on 순이다', async () => {
    const active = await seedLeaveEmployee(env, { hiredOn: '2024-05-01', companyId: env.seed.companyBId });
    const onboarding = await seedLeaveEmployee(env, { hiredOn: '2024-04-01', status: 'ONBOARDING', companyId: env.seed.companyBId });
    await seedLeaveEmployee(env, { hiredOn: '2024-03-01', companyId: env.seed.companyBId, cancelled: true });
    const ids = async (statuses?: string[]) =>
      (await inRequest(env, (c) => readLeaveEmployees(c, env.seed.companyBId, { statuses }), asB())).map((x) => x.id);
    expect(await ids(['ACTIVE'])).toEqual([active]);
    expect(await ids()).toEqual([onboarding, active]);
  });

  it('withCompanyWide: 다른 지점 직원은 안에서만 보이고, 끝나거나 throw 한 뒤에는 다시 안 보인다', async () => {
    const other = await seedLeaveEmployee(env, { hiredOn: '2024-01-01', branchId: branch2 });
    await inRequest(env, async (c) => {
      const seen = async () => (await readLeaveEmployees(c, env.seed.companyAId, { employeeId: other })).length;
      expect(await seen()).toBe(0);
      expect(await withCompanyWide(c, seen)).toBe(1);
      expect(await seen()).toBe(0);
      await expect(withCompanyWide(c, async () => { throw new Error('boom'); })).rejects.toThrow('boom');
      expect(await seen()).toBe(0);
      expect((await c.query('SELECT app.current_company_wide() AS v')).rows[0].v).toBe(false);
    }, { branchId: env.seed.branchAId });
  });

  it('settings: 값이 없으면 OFF·EXCEPTION·빈 이력·정책 없음·잠금 없음', async () => {
    expect(await inRequest(env, (c) => readLeaveSettings(c, env.seed.companyBId), asB()))
      .toEqual({ mode: 'OFF', attendance_basis: 'EXCEPTION', basis_history: [], policies: { annual: null, monthly: null }, started_on: null, locked: false });
  });

  it('settings: mode 는 취소 안 된 마지막 행이고, 같은 요청에서 SET 한 값도 바로 보인다', async () => {
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'HIRE_DATE' }, '2020-01-01T00:00:00Z');
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'FISCAL_JAN1' }, '2020-02-01T00:00:00Z');
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'OFF' }, '2020-03-01T00:00:00Z', { cancelled: true });
    expect((await inRequest(env, (c) => readLeaveSettings(c, env.seed.companyAId))).mode).toBe('FISCAL_JAN1');
    const mode = await inRequest(env, async (c) => {
      await c.query(`SELECT app.manage_company_setting('SET', $1, $2, $3::jsonb)`,
        [env.seed.companyAId, LEAVE_ACCRUAL_KEY, JSON.stringify({ mode: 'HIRE_DATE' })]);
      return (await readLeaveSettings(c, env.seed.companyAId)).mode;
    });
    expect(mode).toBe('HIRE_DATE');
  });

  it('settings: basis 이력은 KST 날짜·UTC 시각이고 현재값은 마지막 행', async () => {
    await seedSetting(env, ATTENDANCE_BASIS_KEY, { basis: 'PUNCH' }, '2020-03-01T15:30:00Z');
    await seedSetting(env, ATTENDANCE_BASIS_KEY, { basis: 'EXCEPTION' }, '2020-03-02T01:00:00Z');
    const s = await inRequest(env, (c) => readLeaveSettings(c, env.seed.companyAId));
    expect(s.basis_history).toEqual([
      { basis: 'PUNCH', from: '2020-03-02', at: '2020-03-01T15:30:00.000Z' },
      { basis: 'EXCEPTION', from: '2020-03-02', at: '2020-03-02T01:00:00.000Z' },
    ]);
    expect(s.attendance_basis).toBe('EXCEPTION');
  });

  it('settings: 법정 정책 id 를 읽고, locked 는 법정 정책 원장 행이 있을 때만(다른 지점 행 포함) true', async () => {
    const statutory = await seedStatutoryPolicies(env);
    const legacy = await seedLegacyPolicy(env);
    const emp = await seedLeaveEmployee(env, { hiredOn: '2024-01-01', branchId: branch2 });
    const read = () => inRequest(env, (c) => readLeaveSettings(c, env.seed.companyAId), { branchId: env.seed.branchAId });
    expect(await read()).toMatchObject({ policies: statutory, locked: false });
    await seedLedger(env, { employeeId: emp, policyId: legacy, eventType: 'ACCRUAL', units: '8', eventDate: '2024-02-01', branchId: branch2 });
    expect((await read()).locked).toBe(false);
    await seedLedger(env, { employeeId: emp, policyId: statutory.monthly, eventType: 'ACCRUAL', units: '8', eventDate: '2024-02-01', branchId: branch2 });
    expect((await read()).locked).toBe(true);
  });

  it('settings: 값 모양이 틀리면 503 LEAVE_SETTINGS_INVALID', async () => {
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'WEEKLY' }, '2020-01-01T00:00:00Z', { companyId: env.seed.companyBId });
    await expect(inRequest(env, (c) => readLeaveSettings(c, env.seed.companyBId), asB()))
      .rejects.toMatchObject({ status: 503, code: 'LEAVE_SETTINGS_INVALID' });
  });

  it('settings: 깨진 행 뒤에 같은 키의 성한 행이 있으면 깨진 행을 건너뛴다(PGR169 M7)', async () => {
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'HIRE_DATE', started_on: '2024-01-01' }, '2021-01-01T00:00:00Z', { companyId: env.seed.companyBId });
    expect(await inRequest(env, (c) => readLeaveSettings(c, env.seed.companyBId), asB()))
      .toMatchObject({ mode: 'HIRE_DATE', started_on: '2024-01-01' });
  });
});
