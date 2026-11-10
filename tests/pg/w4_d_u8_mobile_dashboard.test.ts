import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import { POST as runAttendanceRoute } from '../../src/app/api/v2/engines/attendance/run/route';
import { GET as getDashboardRoute } from '../../src/app/api/v2/analytics/dashboard/route';
import { makeReq } from './fixtures/pgr3_0_fixture';
import {
  createAttendanceEnv,
  destroyAttendanceEnv,
  runRequest,
  seedScenario,
  type AttendanceEnv,
} from './fixtures/pgr5_attendance_fixture';

describe('W4 D-U8 Mobile Dashboard & Clock In Integration Tests (PG)', () => {
  let env: AttendanceEnv;

  beforeAll(async () => {
    env = await createAttendanceEnv();
  });

  afterAll(async () => {
    await destroyAttendanceEnv(env);
  });

  it('should clock in via /api/v2/engines/attendance/run with Idempotency-Key header', async () => {
    const scenario = await seedScenario(env, {
      date: '2026-03-02',
      start: '09:00',
      end: '18:00',
      endDate: '2026-03-02',
      breakMinutes: 60,
    });
    const key = crypto.randomUUID();
    const clockInReq = runRequest(env, scenario, key);
    const clockInHeaders = Object.fromEntries(clockInReq.headers.entries());

    const clockInRes = await runAttendanceRoute(clockInReq);
    expect(clockInRes.status).toBe(200);
    expect(clockInHeaders['idempotency-key']).toBeDefined();

    const body = await clockInRes.json();
    expect(body.written_days).toBe(1);

    // 멱등성 검증: 동일 키로 재요청 시 동일 결과 반환
    const replayReq = runRequest(env, scenario, key);
    const replayRes = await runAttendanceRoute(replayReq);
    expect(replayRes.status).toBe(200);
    expect(await replayRes.json()).toEqual(body);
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
