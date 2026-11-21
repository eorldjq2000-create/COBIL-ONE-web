import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GET as getSettings, PUT as putSettings } from '../../src/app/api/v2/hr/leave-accrual/settings/route';
import { ATTENDANCE_BASIS_KEY, LEAVE_ACCRUAL_KEY } from '../../src/server/hr/leave/settings';
import { initDefaultResources } from '../../src/server/resources';
import { createLeaveEnv, destroyLeaveEnv, seedLedger, seedLeaveEmployee, seedSetting, seedStatutoryPolicies, type LeaveEnv } from './fixtures/pg_leave_accrual_fixture';
import { hrRequest } from './fixtures/w4_h_env';

describe('PGR169 깨진 연차 설정은 PUT 으로 고친다(완성점검 M7) — 시험 순서를 바꾸지 않는다', () => {
  let env: LeaveEnv;
  beforeAll(async () => {
    initDefaultResources();
    env = await createLeaveEnv();
  });
  afterAll(async () => { await destroyLeaveEnv(env); });

  const code = async (res: Response) => (await res.json()).error?.code;
  const put = (body: unknown) => putSettings(hrRequest(env, 'hr/leave-accrual/settings', body, { method: 'PUT' }));
  const get = () => getSettings(hrRequest(env, 'hr/leave-accrual/settings', undefined));
  const settingRows = async () => (await env.admin.query(`SELECT count(*)::int AS n FROM app.company_setting
    WHERE company_id = $1 AND setting_key IN ('hr.leave_accrual', 'hr.attendance_basis')`, [env.seed.companyAId])).rows[0].n as number;

  it('근태 기준 행이 깨지면 GET 503, 근태 기준 없이 PUT 하면 400 LEAVE_BASIS_REQUIRED 이고 설정 쓰기 0', async () => {
    await seedSetting(env, ATTENDANCE_BASIS_KEY, { basis: 'WEEKLY' }, '2020-01-01T00:00:00Z');
    const g = await get();
    expect([g.status, await code(g)]).toEqual([503, 'LEAVE_SETTINGS_INVALID']);
    const before = await settingRows();
    const res = await put({ mode: 'OFF' });
    expect([res.status, await code(res)]).toEqual([400, 'LEAVE_BASIS_REQUIRED']);
    expect(await settingRows()).toBe(before);
  });

  it('근태 기준을 함께 PUT 하면 200 이고 새 행이 깨진 행을 덮어 GET 이 다시 200', async () => {
    const res = await put({ mode: 'OFF', attendance_basis: 'PUNCH' });
    expect(res.status).toBe(200);
    expect((await res.json()).attendance_basis).toBe('PUNCH');
    const g = await get();
    expect(g.status).toBe(200);
    expect((await g.json()).attendance_basis).toBe('PUNCH');
  });

  it('발생 방식 행이 깨지면 같은 방식으로 다시 PUT 해도 방식 행을 새로 써서 200(설정 +1행), GET 200·OFF', async () => {
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'WEEKLY' }, '2021-01-01T00:00:00Z');
    expect((await get()).status).toBe(503);
    const before = await settingRows();
    const res = await put({ mode: 'OFF', attendance_basis: 'PUNCH' });
    expect(res.status).toBe(200);
    expect(await settingRows()).toBe(before + 1);
    const g = await get();
    expect([g.status, (await g.json()).mode]).toEqual([200, 'OFF']);
  });

  it('PGR171 원장이 있는 회사도 방식 행이 깨져 OFF 로 읽히면 방식을 되살리는 PUT 은 200, 되살린 뒤 다른 방식으로 바꾸면 409', async () => {
    const pol = await seedStatutoryPolicies(env);
    const e = await seedLeaveEmployee(env, { hiredOn: '2025-03-15' });
    await seedLedger(env, { employeeId: e, policyId: pol.monthly, eventType: 'ACCRUAL', units: '8', eventDate: '2025-04-15' });
    const now = (await env.admin.query<{ t: string }>('SELECT clock_timestamp()::text AS t')).rows[0].t;
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'WEEKLY' }, now);
    expect((await get()).status).toBe(503);
    const res = await put({ mode: 'HIRE_DATE', attendance_basis: 'PUNCH' });
    expect(res.status).toBe(200);
    expect((await res.json()).mode).toBe('HIRE_DATE');
    const g = await get();
    expect([g.status, (await g.json()).mode]).toEqual([200, 'HIRE_DATE']);
    const again = await put({ mode: 'FISCAL_JAN1', attendance_basis: 'PUNCH' });
    expect([again.status, await code(again)]).toEqual([409, 'LEAVE_MODE_LOCKED']);
  });
});
