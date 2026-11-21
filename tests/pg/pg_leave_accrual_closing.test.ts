import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { writeCompanyAccruals } from '../../src/server/hr/leave/accrual';
import { LEAVE_ACCRUAL_KEY } from '../../src/server/hr/leave/settings';
import {
  createLeaveEnv, destroyLeaveEnv, inRequest, seedLeaveEmployee, seedSetting, seedStatutoryPolicies, type LeaveEnv,
} from './fixtures/pg_leave_accrual_fixture';

const ON = '2000-01-01';
const okFetcher = vi.fn(async (y: number) => ({ success: true, holidays: [{ date: `${y}-01-01`, isHoliday: true }] }));

describe('PGR169 근태·급여 마감 전에는 판정 부여를 확정하지 않는다(완성점검 M3)', () => {
  let env: LeaveEnv;
  let emp: string;
  beforeAll(async () => {
    env = await createLeaveEnv();
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'HIRE_DATE' }, '2020-01-01T00:00:00Z');
    await seedStatutoryPolicies(env);
    emp = await seedLeaveEmployee(env, { hiredOn: '2025-03-15' });
  });
  afterAll(async () => { await destroyLeaveEnv(env); });

  const runA = (today: string) => inRequest(env, (c) => writeCompanyAccruals(c, env.seed.companyAId, today, { effectiveFrom: ON, holidays: okFetcher }));
  const lock = (month: string, o: { locked?: boolean; type?: string } = {}) => env.admin.query(
    `INSERT INTO app.module_closing_lock (id, company_id, branch_id, module_type, lock_year_month, is_locked) VALUES ($1, $2, NULL, $3, $4, $5)`,
    [crypto.randomUUID(), env.seed.companyAId, o.type ?? 'ATTENDANCE', month, o.locked ?? true]);
  const check = async () => (await env.admin.query(`SELECT id, status, granted_hours FROM app.leave_entitlement_check
    WHERE employee_id = $1 AND grant_date = '2025-04-15'`, [emp])).rows[0];
  const accruals = async () => (await env.admin.query(`SELECT count(*)::int AS n FROM app.leave_ledger
    WHERE employee_id = $1 AND event_type = 'ACCRUAL'`, [emp])).rows[0].n as number;

  it('3월만 마감한 회사: 부여일 다음 날에도 2025-04-15 부여는 PROVISIONAL 8시간, ACCRUAL 1행', async () => {
    await lock('2025-03-01');
    await lock('2025-04-01', { locked: false });
    await runA('2025-04-16');
    expect(await check()).toMatchObject({ status: 'PROVISIONAL', granted_hours: 8 });
    expect(await accruals()).toBe(1);
  });

  it('4월을 급여 마감하면 다음 실행에 같은 행이 FINAL, 차이가 없어 ACCRUAL 은 그대로 1행', async () => {
    const before = await check();
    await lock('2025-04-01', { type: 'PAYROLL' });
    await runA('2025-04-17');
    expect(await check()).toMatchObject({ id: before.id, status: 'FINAL', granted_hours: 8 });
    expect(await accruals()).toBe(1);
  });
});
