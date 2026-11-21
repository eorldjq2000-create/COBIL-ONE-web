import crypto from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { clearHolidayCache, primeHolidayCache } from '../../src/lib/holidays/koreanHolidays';
import { runLeaveAccrual } from '../../src/server/hr/leave/accrual';
import { judgementYears, warmLeaveHolidays } from '../../src/server/hr/leave/holidays';
import { afterLeaveTransition } from '../../src/server/hr/leave/requestRules';
import { LEAVE_ACCRUAL_KEY } from '../../src/server/hr/leave/settings';
import {
  createLeaveEnv, destroyLeaveEnv, inRequest, seedLeaveEmployee, seedSetting, seedStatutoryPolicies, type LeaveEnv,
} from './fixtures/pg_leave_accrual_fixture';

const HIRED = '2025-03-15';
const STARTS = '2025-04-20';

describe('PGR164 공휴일 조회는 근태 잠금 밖에서만', () => {
  let env: LeaveEnv;
  let monthly: string;
  const oldKey = process.env.DATA_GO_KR_HOLIDAY_KEY;
  beforeAll(async () => {
    env = await createLeaveEnv();
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'HIRE_DATE', started_on: '2000-01-01' }, '2020-01-01T00:00:00Z');
    monthly = (await seedStatutoryPolicies(env)).monthly;
  });
  afterEach(() => {
    vi.restoreAllMocks();
    clearHolidayCache();
    if (oldKey === undefined) delete process.env.DATA_GO_KR_HOLIDAY_KEY; else process.env.DATA_GO_KR_HOLIDAY_KEY = oldKey;
  });
  afterAll(async () => { await destroyLeaveEnv(env); });

  const submitted = async () => {
    const employeeId = await seedLeaveEmployee(env, { hiredOn: HIRED });
    const id = crypto.randomUUID();
    await env.admin.query(
      `INSERT INTO app.leave_request (id, company_id, branch_id, document_no, employee_id, leave_policy_id, starts_on, ends_on, units, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $7, 8, 'SUBMITTED')`,
      [id, env.seed.companyAId, env.seed.branchAId, `LR-${crypto.randomUUID()}`, employeeId, monthly, STARTS]);
    return id;
  };

  it('판정 해는 asOf 26개월 전 해부터 asOf 해까지', () => {
    expect(judgementYears(STARTS)).toEqual([2023, 2024, 2025]);
    expect(judgementYears('2026-01-05')).toEqual([2023, 2024, 2025, 2026]);
  });

  it('캐시가 비면 제출 판정은 네트워크를 부르지 않고 503 LEAVE_HOLIDAYS_UNAVAILABLE', async () => {
    process.env.DATA_GO_KR_HOLIDAY_KEY = 'test-key';
    const net = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network'));
    const id = await submitted();
    await expect(inRequest(env, (c) => afterLeaveTransition(c, env.seed.companyAId, id, 'SUBMITTED')))
      .rejects.toMatchObject({ status: 503, code: 'LEAVE_HOLIDAYS_UNAVAILABLE' });
    expect(net).not.toHaveBeenCalled();
  });

  it('잠금 밖에서 데운 캐시로 판정하면 제출이 통과하고 잠금 안 네트워크는 0번', async () => {
    process.env.DATA_GO_KR_HOLIDAY_KEY = 'test-key';
    for (const y of judgementYears(STARTS)) primeHolidayCache(y, [{ date: `${y}-01-01`, name: '신정', isHoliday: true }]);
    const net = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network'));
    const id = await submitted();
    await expect(inRequest(env, (c) => afterLeaveTransition(c, env.seed.companyAId, id, 'SUBMITTED'))).resolves.toBeUndefined();
    expect(net).not.toHaveBeenCalled();
  });

  it('데우기는 판정 해마다 한 번씩 묻고 실패해도 던지지 않는다', async () => {
    const fake = vi.fn(async (y: number) => {
      if (y === 2024) throw new Error('down');
      return { success: true, holidays: [{ date: `${y}-01-01`, isHoliday: true }] };
    });
    await expect(warmLeaveHolidays(STARTS, fake)).resolves.toBeUndefined();
    expect(fake.mock.calls.map((c) => c[0])).toEqual([2023, 2024, 2025]);
  });

  it('크론은 회사 루프 전에 판정 해마다 한 번만 묻는다(회사 수와 무관)', async () => {
    const fake = vi.fn(async (y: number) => ({ success: true, holidays: [{ date: `${y}-01-01`, isHoliday: true }] }));
    await runLeaveAccrual('2025-04-16', { effectiveFrom: '2000-01-01', holidays: fake });
    expect(fake.mock.calls.map((c) => c[0])).toEqual([2023, 2024, 2025]);
  });

  it('PGR172 제출 판정도 LeaveRuntime 주입을 받는다(완성점검 M15) — 캐시가 비어도 주입한 공휴일로 통과, 네트워크 0번', async () => {
    process.env.DATA_GO_KR_HOLIDAY_KEY = 'test-key';
    const net = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network'));
    const fake = vi.fn(async (y: number) => ({ success: true, holidays: [{ date: `${y}-01-01`, isHoliday: true }] }));
    const id = await submitted();
    await expect(inRequest(env, (c) => afterLeaveTransition(c, env.seed.companyAId, id, 'SUBMITTED', { holidays: fake })))
      .resolves.toBeUndefined();
    expect(fake).toHaveBeenCalled();
    expect(net).not.toHaveBeenCalled();
  });
});
