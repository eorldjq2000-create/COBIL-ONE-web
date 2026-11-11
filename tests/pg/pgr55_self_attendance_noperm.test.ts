import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import { POST as postAttendanceRoute, GET as getAttendanceRoute } from '../../src/app/api/v2/hr/me/attendance/route';
import {
  createAttendanceEnv,
  destroyAttendanceEnv,
  type AttendanceEnv,
} from './fixtures/pgr5_attendance_fixture';
import { hrRequest } from './fixtures/w4_h_env';
import { initDefaultResources } from '../../src/server/resources';

describe('PGR55: 일반 직원(grant 없는 회원) 본인 출퇴근 시험', () => {
  let env: AttendanceEnv;
  let employeeNoPermId: string;

  beforeAll(async () => {
    initDefaultResources();
    env = await createAttendanceEnv();
    employeeNoPermId = crypto.randomUUID();

    await env.admin.query(
      `INSERT INTO app.employee (id, company_id, branch_id, member_id, employee_no, name, hired_on, status)
       VALUES ($1, $2, $3, $4, $5, '노권한직원', '2026-01-01', 'ACTIVE')`,
      [employeeNoPermId, env.seed.companyAId, env.seed.branchAId, env.seed.memberNoPermId, 'EMP_NOPERM']
    );
  });

  afterAll(async () => {
    await destroyAttendanceEnv(env);
  });

  it('A1 일반 직원 출근: grant 없는 직원도 본인 출근 기록 가능 (201, source MOBILE)', async () => {
    const res = await postAttendanceRoute(
      hrRequest(env, 'hr/me/attendance', { event_type: 'CLOCK_IN' }, { token: env.deniedToken })
    );
    expect(res.status).toBe(201);

    const evRes = await env.admin.query(
      'SELECT employee_id, source, event_type FROM app.attendance_event WHERE company_id = $1 AND employee_id = $2',
      [env.seed.companyAId, employeeNoPermId]
    );
    expect(evRes.rows.length).toBe(1);
    expect(evRes.rows[0].employee_id).toBe(employeeNoPermId);
    expect(evRes.rows[0].source).toBe('MOBILE');
  });

  it('A2 일반 직원 오늘 조회: grant 없는 직원도 본인 오늘 출퇴근 조회 가능 (200, events length 1)', async () => {
    const res = await getAttendanceRoute(
      hrRequest(env, 'hr/me/attendance', undefined, { token: env.deniedToken })
    );
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.events.length).toBe(1);
    expect(body.events[0].event_type).toBe('CLOCK_IN');
  });

  it('A3 직원 행 없음: member_id 행이 없는 회원은 404 EMPLOYEE_NOT_FOUND', async () => {
    const res = await postAttendanceRoute(
      hrRequest(env, 'hr/me/attendance', { event_type: 'CLOCK_IN' }, { token: env.token })
    );
    expect(res.status).toBe(404);

    const body = await res.json();
    expect(body.error?.code ?? body.code).toBe('EMPLOYEE_NOT_FOUND');

    const evCheck = await env.admin.query(
      'SELECT COUNT(*)::int AS cnt FROM app.attendance_event WHERE company_id = $1 AND employee_id != $2',
      [env.seed.companyAId, employeeNoPermId]
    );
    expect(evCheck.rows[0].cnt).toBe(0);
  });
});
