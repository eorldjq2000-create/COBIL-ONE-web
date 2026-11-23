import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as runCron } from '../../src/app/api/v2/cron/leave-accrual/route';
import { POST as runAttendance } from '../../src/app/api/v2/engines/attendance/run/route';
import { POST as postMine } from '../../src/app/api/v2/hr/me/leave-requests/route';
import { POST as transitionResource } from '../../src/app/api/v2/r/[resource]/[id]/transition/route';
import { PERSONAL_DATA_TABLES } from '../../src/server/audit/personalDataTables';
import { runLeaveAccrual } from '../../src/server/hr/leave/accrual';
import { readLeaveBalance } from '../../src/server/hr/leave/balance';
import { LEAVE_ACCRUAL_KEY } from '../../src/server/hr/leave/settings';
import { initDefaultResources } from '../../src/server/resources';
import {
  createLeaveEnv, destroyLeaveEnv, inRequest, seedLeaveEmployee, seedLegacyPolicy, seedSetting, seedStatutoryPolicies,
  type LeaveEnv,
} from './fixtures/pg_leave_accrual_fixture';
import { hrRequest } from './fixtures/w4_h_env';

describe('PGR185 leave audit followups', () => {
  let env: LeaveEnv;
  let nonStatPolicy: string;
  let emp: string;

  beforeAll(async () => {
    initDefaultResources();
    env = await createLeaveEnv();
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'HIRE_DATE' }, '2020-01-01T00:00:00Z');
    await seedStatutoryPolicies(env);
    nonStatPolicy = await seedLegacyPolicy(env);
    emp = await seedLeaveEmployee(env, { hiredOn: '2025-03-15', memberId: env.seed.memberNoPermId });
  });
  afterAll(async () => { await destroyLeaveEnv(env); });

  it('PERSONAL_DATA_TABLES includes leave_entitlement_check', () => {
    expect(PERSONAL_DATA_TABLES.has('leave_entitlement_check')).toBe(true);
  });

  it('M4: non-statutory leave request create/submit/approve leaves statutory annual and monthly balances unchanged', async () => {
    const before = await inRequest(env, (c) => readLeaveBalance(c, env.seed.companyAId, emp, '2025-06-20', '2025-06-20'));

    const created = await postMine(hrRequest(env, 'hr/me/leave-requests', {
      leave_policy_id: nonStatPolicy,
      starts_on: '2025-06-20',
      ends_on: '2025-06-20',
      units: '8',
    }, { token: env.deniedToken }));
    expect(created.status).toBe(201);
    const reqRow = await created.json() as { id: string; status: string };
    expect(reqRow.status).toBe('SUBMITTED');

    const approved = await transitionResource(
      hrRequest(env, `r/leave-requests/${reqRow.id}/transition`, { from: 'SUBMITTED', to: 'APPROVED' }),
      { params: Promise.resolve({ resource: 'leave-requests', id: reqRow.id }) },
    );
    expect(approved.status).toBe(200);
    expect((await approved.json()).status).toBe('APPROVED');

    const engine = await runAttendance(
      hrRequest(env, 'engines/attendance/run', { starts_on: '2025-06-20', ends_on: '2025-06-20', employee_id: emp }),
    );
    expect(engine.status).toBe(200);

    const after = await inRequest(env, (c) => readLeaveBalance(c, env.seed.companyAId, emp, '2025-06-20', '2025-06-20'));
    expect(after.annual?.used_hours).toBe(before.annual?.used_hours);
    expect(after.annual?.available_hours).toBe(before.annual?.available_hours);
    expect(after.monthly?.used_hours).toBe(before.monthly?.used_hours);
    expect(after.monthly?.available_hours).toBe(before.monthly?.available_hours);
  });

  it('M8: cron route returns 200 on valid run and 500 when all company routes fail', async () => {
    const saved = process.env.CRON_SECRET;
    process.env.CRON_SECRET = 'pgr185-secret';
    try {
      await env.admin.query('INSERT INTO app.leave_accrual_route (company_id, actor_member_id) VALUES ($1, $2)',
        [env.seed.companyAId, env.seed.memberAId]);

      const direct = await runLeaveAccrual('2025-06-20');
      expect(direct).toMatchObject({ companies: 1, errors: 0 });

      const callCron = () => runCron(new Request('http://localhost/api/v2/cron/leave-accrual',
        { method: 'POST', headers: { 'x-cron-secret': 'pgr185-secret' } }));

      const okRes = await callCron();
      expect(okRes.status).toBe(200);
      expect(await okRes.json()).toMatchObject({ companies: 1, errors: 0 });

      await env.admin.query('UPDATE app.leave_accrual_route SET actor_member_id = $2 WHERE company_id = $1',
        [env.seed.companyAId, crypto.randomUUID()]);

      const failRes = await callCron();
      expect(failRes.status).toBe(500);
      expect(await failRes.json()).toMatchObject({ companies: 1, errors: 1 });
    } finally {
      if (saved === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = saved;
    }
  });
});
