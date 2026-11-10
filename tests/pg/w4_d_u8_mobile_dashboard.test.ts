import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import { POST as postAttendanceRoute, GET as getAttendanceRoute } from '../../src/app/api/v2/hr/me/attendance/route';
import { GET as getDashboardRoute } from '../../src/app/api/v2/analytics/dashboard/route';
import { makeReq } from './fixtures/pgr3_0_fixture';
import {
  createAttendanceEnv,
  destroyAttendanceEnv,
  type AttendanceEnv,
} from './fixtures/pgr5_attendance_fixture';
import { hrRequest } from './fixtures/w4_h_env';

describe('W4 D-U8 Mobile Dashboard & Clock In Integration Tests (PG)', () => {
  let env: AttendanceEnv;
  let selfEmployeeId: string;

  beforeAll(async () => {
    env = await createAttendanceEnv();
    selfEmployeeId = crypto.randomUUID();
    await env.admin.query(
      `INSERT INTO app.employee (id, company_id, branch_id, member_id, employee_no, name, hired_on, status)
       VALUES ($1, $2, $3, $4, $5, '본인직원', '2020-01-01', 'ACTIVE')`,
      [selfEmployeeId, env.seed.companyAId, env.seed.branchAId, env.seed.memberAId, 'EMP_SELF_A']
    );
  });

  afterAll(async () => {
    await destroyAttendanceEnv(env);
  });

  it('POST /api/v2/hr/me/attendance CLOCK_IN 은 본인 직원으로 attendance_event 1행을 만든다', async () => {
    await env.admin.query('DELETE FROM app.attendance_event WHERE company_id = $1', [env.seed.companyAId]);
    const req = hrRequest(env, 'hr/me/attendance', { event_type: 'CLOCK_IN' });
    const res = await postAttendanceRoute(req);
    expect([200, 201]).toContain(res.status);

    const check = await env.admin.query(
      'SELECT employee_id, event_type, source FROM app.attendance_event WHERE company_id = $1',
      [env.seed.companyAId]
    );
    expect(check.rows.length).toBe(1);
    expect(check.rows[0].employee_id).toBe(selfEmployeeId);
    expect(check.rows[0].event_type).toBe('CLOCK_IN');
    expect(check.rows[0].source).toBe('MOBILE');
  });

  it('같은 Idempotency-Key 재시도는 행을 하나만 만든다', async () => {
    await env.admin.query('DELETE FROM app.attendance_event WHERE company_id = $1', [env.seed.companyAId]);
    const key = crypto.randomUUID();
    const req1 = hrRequest(env, 'hr/me/attendance', { event_type: 'CLOCK_IN' }, { key });
    const res1 = await postAttendanceRoute(req1);
    expect([200, 201]).toContain(res1.status);

    const req2 = hrRequest(env, 'hr/me/attendance', { event_type: 'CLOCK_IN' }, { key });
    const res2 = await postAttendanceRoute(req2);
    expect([200, 201]).toContain(res2.status);

    const check = await env.admin.query(
      'SELECT employee_id, event_type, source FROM app.attendance_event WHERE company_id = $1',
      [env.seed.companyAId]
    );
    expect(check.rows.length).toBe(1);
  });

  it('본문에 employee_id 나 occurred_at 을 넣으면 400 이고 행이 생기지 않는다', async () => {
    await env.admin.query('DELETE FROM app.attendance_event WHERE company_id = $1', [env.seed.companyAId]);
    const req = hrRequest(env, 'hr/me/attendance', {
      event_type: 'CLOCK_IN',
      employee_id: selfEmployeeId,
      occurred_at: '2026-11-10T09:00:00Z',
    });
    const res = await postAttendanceRoute(req);
    expect(res.status).toBe(400);

    const check = await env.admin.query(
      'SELECT employee_id, event_type, source FROM app.attendance_event WHERE company_id = $1',
      [env.seed.companyAId]
    );
    expect(check.rows.length).toBe(0);
  });

  it('GET /api/v2/hr/me/attendance 는 오늘(KST) 본인 이벤트만 시각 순으로 돌려준다', async () => {
    await env.admin.query('DELETE FROM app.attendance_event WHERE company_id = $1', [env.seed.companyAId]);
    const otherEmployeeId = crypto.randomUUID();
    await env.admin.query(
      `INSERT INTO app.employee (id, company_id, branch_id, employee_no, name, hired_on, status)
       VALUES ($1, $2, $3, $4, '다른직원', '2020-01-01', 'ACTIVE')`,
      [otherEmployeeId, env.seed.companyAId, env.seed.branchAId, 'EMP_OTHER_1']
    );

    await env.admin.query(
      `INSERT INTO app.attendance_event (company_id, branch_id, employee_id, event_type, occurred_at, source, idempotency_key)
       VALUES ($1, $2, $3, 'CLOCK_IN', (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Seoul')::date + interval '9 hours', 'MOBILE', $4)`,
      [env.seed.companyAId, env.seed.branchAId, selfEmployeeId, crypto.randomUUID()]
    );
    await env.admin.query(
      `INSERT INTO app.attendance_event (company_id, branch_id, employee_id, event_type, occurred_at, source, idempotency_key)
       VALUES ($1, $2, $3, 'CLOCK_OUT', (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Seoul')::date + interval '18 hours', 'MOBILE', $4)`,
      [env.seed.companyAId, env.seed.branchAId, selfEmployeeId, crypto.randomUUID()]
    );

    await env.admin.query(
      `INSERT INTO app.attendance_event (company_id, branch_id, employee_id, event_type, occurred_at, source, idempotency_key)
       VALUES ($1, $2, $3, 'CLOCK_IN', (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Seoul')::date + interval '9 hours', 'MOBILE', $4)`,
      [env.seed.companyAId, env.seed.branchAId, otherEmployeeId, crypto.randomUUID()]
    );

    await env.admin.query(
      `INSERT INTO app.attendance_event (company_id, branch_id, employee_id, event_type, occurred_at, source, idempotency_key)
       VALUES ($1, $2, $3, 'CLOCK_IN', (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Seoul')::date - interval '1 day' + interval '9 hours', 'MOBILE', $4)`,
      [env.seed.companyAId, env.seed.branchAId, selfEmployeeId, crypto.randomUUID()]
    );

    const req = hrRequest(env, 'hr/me/attendance', undefined, { method: 'GET' });
    const res = await getAttendanceRoute(req);
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(Array.isArray(body.events)).toBe(true);
    expect(body.events.length).toBe(2);
    expect(body.events[0].event_type).toBe('CLOCK_IN');
    expect(body.events[0]).toHaveProperty('occurred_at');
    expect(body.events[1].event_type).toBe('CLOCK_OUT');
    expect(body.events[1]).toHaveProperty('occurred_at');
    expect(new Date(body.events[0].occurred_at).getTime()).toBeLessThan(new Date(body.events[1].occurred_at).getTime());
  });

  it('본인 직원 행이 없는 멤버는 404 EMPLOYEE_NOT_FOUND', async () => {
    await env.admin.query('DELETE FROM app.attendance_event WHERE company_id = $1', [env.seed.companyAId]);
    const req = hrRequest(env, 'hr/me/attendance', { event_type: 'CLOCK_IN' }, { token: env.deniedToken });
    const res = await postAttendanceRoute(req);
    expect(res.status).toBe(404);

    const body = await res.json();
    expect(body.error?.code ?? body.error).toBe('EMPLOYEE_NOT_FOUND');

    const check = await env.admin.query(
      'SELECT employee_id, event_type, source FROM app.attendance_event WHERE company_id = $1',
      [env.seed.companyAId]
    );
    expect(check.rows.length).toBe(0);
  });

  it('GET /api/v2/analytics/dashboard returns KPI payload for mobile dashboard', async () => {
    const req = makeReq({
      method: 'GET',
      url: '/api/v2/analytics/dashboard',
      token: env.token,
      companyId: env.seed.companyAId,
    });

    const res = await getDashboardRoute(req);
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body).toHaveProperty('production');
    expect(typeof body.production.pct).toBe('number');
    expect(body).toHaveProperty('approvals');
    expect(typeof body.approvals.pending).toBe('number');
  });
});
