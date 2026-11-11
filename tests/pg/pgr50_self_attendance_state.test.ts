import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import { POST as postAttendanceRoute } from '../../src/app/api/v2/hr/me/attendance/route';
import {
  createAttendanceEnv,
  destroyAttendanceEnv,
  type AttendanceEnv,
} from './fixtures/pgr5_attendance_fixture';
import { hrRequest } from './fixtures/w4_h_env';

describe('PGR50 Self Attendance State Tests (PG)', () => {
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

  const clearEvents = () =>
    env.admin.query('DELETE FROM app.attendance_event WHERE company_id = $1', [env.seed.companyAId]);

  const getEvents = () =>
    env.admin.query<{ event_type: string }>(
      'SELECT event_type FROM app.attendance_event WHERE company_id = $1 AND employee_id = $2',
      [env.seed.companyAId, selfEmployeeId]
    );

  it('출근 뒤 다시 출근하면 409 ALREADY_CLOCKED_IN 이고 이벤트는 1줄', async () => {
    await clearEvents();
    const res1 = await postAttendanceRoute(hrRequest(env, 'hr/me/attendance', { event_type: 'CLOCK_IN' }));
    expect([200, 201]).toContain(res1.status);

    const res2 = await postAttendanceRoute(hrRequest(env, 'hr/me/attendance', { event_type: 'CLOCK_IN' }));
    expect(res2.status).toBe(409);
    const body2 = await res2.json();
    expect(body2.error?.code ?? body2.code).toBe('ALREADY_CLOCKED_IN');

    const check = await getEvents();
    const clockIns = check.rows.filter((r) => r.event_type === 'CLOCK_IN');
    expect(clockIns.length).toBe(1);
  });

  it('출근 없이 퇴근하면 409 NOT_CLOCKED_IN 이고 이벤트 0줄', async () => {
    await clearEvents();
    const res = await postAttendanceRoute(hrRequest(env, 'hr/me/attendance', { event_type: 'CLOCK_OUT' }));
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error?.code ?? body.code).toBe('NOT_CLOCKED_IN');

    const check = await getEvents();
    expect(check.rows.length).toBe(0);
  });

  it('출근 → 퇴근 → 다시 출근은 모두 201', async () => {
    await clearEvents();
    const res1 = await postAttendanceRoute(hrRequest(env, 'hr/me/attendance', { event_type: 'CLOCK_IN' }));
    expect([200, 201]).toContain(res1.status);

    const res2 = await postAttendanceRoute(hrRequest(env, 'hr/me/attendance', { event_type: 'CLOCK_OUT' }));
    expect([200, 201]).toContain(res2.status);

    const res3 = await postAttendanceRoute(hrRequest(env, 'hr/me/attendance', { event_type: 'CLOCK_IN' }));
    expect([200, 201]).toContain(res3.status);

    const check = await getEvents();
    expect(check.rows.length).toBe(3);
  });

  it('퇴근 뒤 다시 퇴근하면 409 NOT_CLOCKED_IN', async () => {
    await clearEvents();
    const res1 = await postAttendanceRoute(hrRequest(env, 'hr/me/attendance', { event_type: 'CLOCK_IN' }));
    expect([200, 201]).toContain(res1.status);

    const res2 = await postAttendanceRoute(hrRequest(env, 'hr/me/attendance', { event_type: 'CLOCK_OUT' }));
    expect([200, 201]).toContain(res2.status);

    const res3 = await postAttendanceRoute(hrRequest(env, 'hr/me/attendance', { event_type: 'CLOCK_OUT' }));
    expect(res3.status).toBe(409);
    const body3 = await res3.json();
    expect(body3.error?.code ?? body3.code).toBe('NOT_CLOCKED_IN');
  });

  it('어제 출근만 있고 퇴근이 없어도 오늘 출근은 201', async () => {
    await clearEvents();
    await env.admin.query(
      `INSERT INTO app.attendance_event (company_id, branch_id, employee_id, event_type, occurred_at, source, idempotency_key)
       VALUES ($1, $2, $3, 'CLOCK_IN', clock_timestamp() - interval '30 hours', 'MOBILE', $4)`,
      [env.seed.companyAId, env.seed.branchAId, selfEmployeeId, crypto.randomUUID()]
    );
    const res = await postAttendanceRoute(hrRequest(env, 'hr/me/attendance', { event_type: 'CLOCK_IN' }));
    expect([200, 201]).toContain(res.status);
  });

  it('24시간 안의 출근(어제 밤)이면 퇴근 201', async () => {
    await clearEvents();
    await env.admin.query(
      `INSERT INTO app.attendance_event (company_id, branch_id, employee_id, event_type, occurred_at, source, idempotency_key)
       VALUES ($1, $2, $3, 'CLOCK_IN', clock_timestamp() - interval '8 hours', 'MOBILE', $4)`,
      [env.seed.companyAId, env.seed.branchAId, selfEmployeeId, crypto.randomUUID()]
    );
    const res = await postAttendanceRoute(hrRequest(env, 'hr/me/attendance', { event_type: 'CLOCK_OUT' }));
    expect([200, 201]).toContain(res.status);
  });

  it('24시간 넘은 출근뿐이면 퇴근 409 NOT_CLOCKED_IN', async () => {
    await clearEvents();
    await env.admin.query(
      `INSERT INTO app.attendance_event (company_id, branch_id, employee_id, event_type, occurred_at, source, idempotency_key)
       VALUES ($1, $2, $3, 'CLOCK_IN', clock_timestamp() - interval '30 hours', 'MOBILE', $4)`,
      [env.seed.companyAId, env.seed.branchAId, selfEmployeeId, crypto.randomUUID()]
    );
    const res = await postAttendanceRoute(hrRequest(env, 'hr/me/attendance', { event_type: 'CLOCK_OUT' }));
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error?.code ?? body.code).toBe('NOT_CLOCKED_IN');
  });

  it('취소된 출근은 상태로 치지 않는다', async () => {
    await clearEvents();
    const insertRes = await env.admin.query<{ id: string }>(
      `INSERT INTO app.attendance_event (company_id, branch_id, employee_id, event_type, occurred_at, source, idempotency_key)
       VALUES ($1, $2, $3, 'CLOCK_IN', clock_timestamp(), 'MOBILE', $4)
       RETURNING id`,
      [env.seed.companyAId, env.seed.branchAId, selfEmployeeId, crypto.randomUUID()]
    );
    await env.admin.query(
      `UPDATE app.attendance_event
       SET cancelled_at = now(), cancelled_by = $1, cancel_reason = '취소'
       WHERE id = $2`,
      [env.seed.userAId, insertRes.rows[0].id]
    );
    const res = await postAttendanceRoute(hrRequest(env, 'hr/me/attendance', { event_type: 'CLOCK_IN' }));
    expect([200, 201]).toContain(res.status);
  });

  it('동시에 두 번 출근해도 한 줄만 들어간다', async () => {
    await clearEvents();
    const req1 = hrRequest(env, 'hr/me/attendance', { event_type: 'CLOCK_IN' }, { key: crypto.randomUUID() });
    const req2 = hrRequest(env, 'hr/me/attendance', { event_type: 'CLOCK_IN' }, { key: crypto.randomUUID() });
    const [res1, res2] = await Promise.all([
      postAttendanceRoute(req1),
      postAttendanceRoute(req2),
    ]);
    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([201, 409]);
    const check = await getEvents();
    expect(check.rows.length).toBe(1);
  });
});
