import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import { POST } from '../../src/app/api/v2/engines/attendance/run/route';
import { GET } from '../../src/app/api/v2/engines/attendance/route';
import { GET as balances } from '../../src/app/api/v2/engines/attendance/leave-balances/route';
import { makeReq } from './fixtures/pgr3_0_fixture';
import { createAttendanceEnv, destroyAttendanceEnv, postedLeave, runRequest, seedScenario, storedDay, type AttendanceEnv } from './fixtures/pgr5_attendance_fixture';

describe('PGR5 attendance: actual PostgreSQL inputs, parity and idempotency', () => {
  let env: AttendanceEnv;
  beforeAll(async () => { env = await createAttendanceEnv(); });
  afterAll(async () => { await destroyAttendanceEnv(env); });

  it.each([
    ['2026-03-02', '09:00', '18:00', '2026-03-02', 60, 480, 0, 0, 0],
    ['2026-03-03', '20:00', '07:00', '2026-03-04', 60, 600, 120, 480, 0],
    ['2026-03-08', '22:00', '06:00', '2026-03-09', 30, 450, 0, 480, 450],
  ] as const)('run persists old parity values for %s %s-%s', async (date, start, end, endDate, breakMinutes, worked, overtime, night, holiday) => {
    const scenario = await seedScenario(env, { date, start, end, endDate, breakMinutes });
    const key = crypto.randomUUID();
    const response = await POST(runRequest(env, scenario, key));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({ written_days: 1, written_leave_entries: 1 });
    const rows = await storedDay(env, scenario);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ worked_minutes: worked, overtime_minutes: overtime,
      night_minutes: night, holiday_minutes: holiday, branch_id: env.seed.branchAId });
    const ledger = await postedLeave(env, scenario);
    expect(ledger).toHaveLength(1);
    expect(ledger[0].units).toBe('-1.2500');
    const replay = await POST(runRequest(env, scenario, key));
    expect(replay.status).toBe(200);
    expect(await replay.json()).toEqual(body);
    expect(await storedDay(env, scenario)).toHaveLength(1);
    expect(await postedLeave(env, scenario)).toHaveLength(1);

    const rerun = await POST(runRequest(env, scenario));
    expect(rerun.status).toBe(200);
    expect(await rerun.json()).toMatchObject({ written_days: 0, written_leave_entries: 0 });
    const list = await GET(makeReq({ method: 'GET', url: '/api/v2/engines/attendance',
      token: env.token, companyId: env.seed.companyAId,
      search: { starts_on: date, ends_on: date, employee_id: scenario.employee } }));
    expect(list.status).toBe(200);
    const listed = await list.json();
    expect(listed.rows).toHaveLength(1);
    expect(listed.rows[0].work_date).toBe(date);
    expect(listed.rows[0]).not.toHaveProperty('name');
    const balance = await balances(makeReq({ method: 'GET', url: '/api/v2/engines/attendance/leave-balances',
      token: env.token, companyId: env.seed.companyAId,
      search: { employee_id: scenario.employee, as_of: date } }));
    expect(balance.status).toBe(200);
    expect((await balance.json()).rows).toEqual([{ leave_policy_id: scenario.policy, balance_units: '8.7500' }]);
  });

  it('approved quantities retain numeric(10,4) precision and maximum without monetary Number conversion', async () => {
    for (const units of ['0.0001', '999999.9999']) {
      const scenario = await seedScenario(env, { units });
      expect((await POST(runRequest(env, scenario))).status).toBe(200);
      expect((await postedLeave(env, scenario))[0].units).toBe(`-${units}`);
    }
  });

  it('empty punches produce scheduled zero-work day, and unapproved leave is not posted', async () => {
    const scenario = await seedScenario(env, { noEvents: true });
    await env.admin.query(`UPDATE app.leave_request SET status = 'SUBMITTED' WHERE id = $1`, [scenario.leave]);
    const response = await POST(runRequest(env, scenario));
    expect(response.status).toBe(200);
    expect((await storedDay(env, scenario))[0]).toMatchObject({ scheduled_minutes: 480, worked_minutes: 0 });
    expect(await postedLeave(env, scenario)).toHaveLength(0);
  });
});
