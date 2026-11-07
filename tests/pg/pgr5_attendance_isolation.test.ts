import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import { POST } from '../../src/app/api/v2/engines/attendance/run/route';
import { makeReq } from './fixtures/pgr3_0_fixture';
import {
  createAttendanceEnv,
  destroyAttendanceEnv,
  postedLeave,
  runRequest,
  seedScenario,
  storedDay,
  type AttendanceEnv,
} from './fixtures/pgr5_attendance_fixture';

describe('PGR5 attendance: isolation, permissions, closing and concurrency', () => {
  let env: AttendanceEnv;
  beforeAll(async () => {
    env = await createAttendanceEnv();
  });
  afterAll(async () => {
    await destroyAttendanceEnv(env);
  });

  it('unauthorized member returns 403 and writes 0 rows', async () => {
    const scenario = await seedScenario(env, { date: '2026-03-10' });
    const req = makeReq({
      method: 'POST',
      url: '/api/v2/engines/attendance/run',
      token: env.deniedToken,
      companyId: env.seed.companyAId,
      body: { starts_on: scenario.date, ends_on: scenario.date, employee_id: scenario.employee },
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(await storedDay(env, scenario)).toHaveLength(0);
    expect(await postedLeave(env, scenario)).toHaveLength(0);
  });

  it('tenant isolation: company B cannot run or affect company A data', async () => {
    const scenarioA = await seedScenario(env, { date: '2026-03-11' });
    const reqCross = makeReq({
      method: 'POST',
      url: '/api/v2/engines/attendance/run',
      token: env.tokenB,
      companyId: env.seed.companyBId,
      body: { starts_on: scenarioA.date, ends_on: scenarioA.date, employee_id: scenarioA.employee },
    });
    const resCross = await POST(reqCross);
    expect(resCross.status).toBe(404);
    expect(await storedDay(env, scenarioA)).toHaveLength(0);
  });

  it('closed period with module_closing_lock returns 409 and writes 0 rows', async () => {
    const date = '2026-03-12';
    const scenario = await seedScenario(env, { date });
    await env.admin.query(
      `INSERT INTO app.module_closing_lock
         (id, company_id, module_type, lock_year_month, is_locked)
       VALUES ($1, $2, 'ATTENDANCE', '2026-03-01', true)`,
      [crypto.randomUUID(), env.seed.companyAId]
    );
    try {
      const res = await POST(runRequest(env, scenario));
      expect(res.status).toBe(409);
      expect(await storedDay(env, scenario)).toHaveLength(0);
      expect(await postedLeave(env, scenario)).toHaveLength(0);
    } finally {
      await env.admin.query(
        `DELETE FROM app.module_closing_lock WHERE company_id = $1 AND module_type = 'ATTENDANCE'`,
        [env.seed.companyAId]
      );
    }
  });

  it('confirmed attendance day returns 409 on subsequent run and does not overwrite', async () => {
    const scenario = await seedScenario(env, { date: '2026-03-13' });
    const firstRes = await POST(runRequest(env, scenario));
    expect(firstRes.status).toBe(200);

    await env.admin.query(
      `UPDATE app.attendance_day SET status = 'CONFIRMED' WHERE employee_id = $1 AND work_date = $2`,
      [scenario.employee, scenario.date]
    );

    const rerunRes = await POST(runRequest(env, scenario));
    expect(rerunRes.status).toBe(409);
    const rows = await storedDay(env, scenario);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe('CONFIRMED');
  });

  it('parallel concurrent runs yield 1 set of rows or 409 conflict', async () => {
    const scenario = await seedScenario(env, { date: '2026-03-14' });
    const [res1, res2] = await Promise.all([
      POST(runRequest(env, scenario, crypto.randomUUID())),
      POST(runRequest(env, scenario, crypto.randomUUID())),
    ]);
    const statuses = [res1.status, res2.status];
    expect(statuses).toContain(200);
    expect([200, 409]).toContain(res1.status);
    expect([200, 409]).toContain(res2.status);
    expect(await storedDay(env, scenario)).toHaveLength(1);
    expect(await postedLeave(env, scenario)).toHaveLength(1);
  });

  it('boundary inputs: period over 31 days or invalid dates return 400', async () => {
    const scenario = await seedScenario(env, { date: '2026-03-15' });
    const reqTooLong = makeReq({
      method: 'POST',
      url: '/api/v2/engines/attendance/run',
      token: env.token,
      companyId: env.seed.companyAId,
      body: { starts_on: '2026-03-01', ends_on: '2026-04-05', employee_id: scenario.employee },
    });
    const resTooLong = await POST(reqTooLong);
    expect(resTooLong.status).toBe(400);

    const reqInvalid = makeReq({
      method: 'POST',
      url: '/api/v2/engines/attendance/run',
      token: env.token,
      companyId: env.seed.companyAId,
      body: { starts_on: 'not-a-date', ends_on: '2026-03-15' },
    });
    const resInvalid = await POST(reqInvalid);
    expect(resInvalid.status).toBe(400);
  });
});
