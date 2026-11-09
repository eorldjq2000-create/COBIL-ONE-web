import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as createResource } from '../../src/app/api/v2/r/[resource]/route';
import { initDefaultResources } from '../../src/server/resources';
import { makeReq } from './fixtures/pgr3_0_fixture';
import { createAttendanceEnv, destroyAttendanceEnv, type AttendanceEnv } from './fixtures/pgr5_attendance_fixture';
import { POST as shifts } from '../../src/app/api/v2/hr/shifts/route';
import { GET as capacity } from '../../src/app/api/v2/hr/shift-capacity/route';
import { readShiftCapacity } from '../../src/server/hr/w4/shiftCapacity';
import { withRequest } from '../../src/server/db/withRequest';
import { hrRequest } from './fixtures/w4_h_env';
import { seedAssignment, seedEmployee, seedPattern } from './fixtures/w4_h_seed';

describe('W4 H shifts: real HTTP and isolated PostgreSQL', () => {
  let env: AttendanceEnv;
  beforeAll(async () => {
    initDefaultResources();
    env = await createAttendanceEnv();
  });
  afterAll(async () => { await destroyAttendanceEnv(env); });

  it.each([
    ['09:00', '09:00', 0],
    ['22:00', '06:00', 480],
    ['22:00', '06:00', 481],
    ['09:00', '18:00', -1],
  ])('rejects invalid pattern %s-%s with break %s without writing', async (start, end, minutes) => {
    const code = randomUUID();
    const response = await createResource(makeReq({
      method: 'POST', url: '/api/v2/r/shift-patterns', token: env.token,
      companyId: env.seed.companyAId,
      body: { code, name: 'W4 shift', start_time: start, end_time: end, break_minutes: minutes },
    }), { params: Promise.resolve({ resource: 'shift-patterns' }) });
    expect(response.status).toBe(400);
    const stored = await env.admin.query('SELECT id FROM app.shift_pattern WHERE company_id=$1 AND code=$2',
      [env.seed.companyAId, code]);
    expect(stored.rows).toEqual([]);
  });

  const assignment = (employee: string, pattern: string, date: string) => ({
    employee_id: employee, shift_pattern_id: pattern, work_date: date, is_holiday: false,
  });
  it('saves overnight shifts and exposes exactly 420 minutes through HTTP and N client', async () => {
    const employee = await seedEmployee(env);
    const patternResponse = await shifts(hrRequest(env, 'hr/shifts', { action: 'create-pattern', pattern: {
      code: randomUUID(), name: 'Night shift', start_time: '22:00', end_time: '06:00', break_minutes: 60,
    } }));
    expect(patternResponse.status).toBe(200);
    const { id } = await patternResponse.json();
    const body = { action: 'assign', assignments: [assignment(employee, id, '2026-10-01')] };
    const key = randomUUID();
    const response = await shifts(hrRequest(env, 'hr/shifts', body, { key }));
    expect(response.status).toBe(200);
    const saved = await response.json();
    expect((await shifts(hrRequest(env, 'hr/shifts', body, { key }))).status).toBe(200);
    const replay = await shifts(hrRequest(env, 'hr/shifts', body, { key }));
    expect(await replay.json()).toEqual(saved);
    const changed = await shifts(hrRequest(env, 'hr/shifts', { ...body,
      assignments: [assignment(employee, id, '2026-10-02')] }, { key }));
    expect(changed.status).toBe(409);
    const query = { starts_on: '2026-10-01', ends_on: '2026-10-01', shift_pattern_id: id };
    const http = await capacity(hrRequest(env, `hr/shift-capacity?${new URLSearchParams(query)}`));
    expect(http.status).toBe(200);
    const result = await http.json();
    const direct = await withRequest({ user_id: env.seed.userAId, companyId: env.seed.companyAId },
      client => readShiftCapacity(client, { companyId: env.seed.companyAId, branchId: null, ...query }));
    expect(result).toEqual(direct);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toEqual({ shift_pattern_id: id, work_date: '2026-10-01',
      start_time: '22:00', end_time: '06:00', break_minutes: 60, available_minutes: 420,
      assignment_count: 1, version: expect.stringMatching(/^w4-s1:[a-f0-9]{64}$/) });
    const stored = await env.admin.query(`SELECT id FROM app.shift_assignment WHERE employee_id=$1`, [employee]);
    expect(stored.rows).toHaveLength(1);
  });

  it('rolls back the whole batch on cross-company employee or cancelled pattern', async () => {
    const employee = await seedEmployee(env);
    const other = await seedEmployee(env, env.seed.companyBId, null);
    const pattern = await seedPattern(env);
    const response = await shifts(hrRequest(env, 'hr/shifts', { action: 'assign', assignments: [
      assignment(employee, pattern, '2026-10-03'), assignment(other, pattern, '2026-10-04'),
    ] }));
    expect(response.status).toBe(403);
    expect((await env.admin.query('SELECT id FROM app.shift_assignment WHERE employee_id=$1', [employee])).rows).toEqual([]);
    await env.admin.query(`UPDATE app.shift_pattern SET cancelled_at=clock_timestamp(),cancelled_by=$2,
      cancel_reason='Fixture cancellation' WHERE id=$1`, [pattern, env.seed.memberAId]);
    expect((await shifts(hrRequest(env, 'hr/shifts', { action: 'assign',
      assignments: [assignment(employee, pattern, '2026-10-03')] }))).status).toBe(404);
  });

  it('rejects overlap across neighbouring days and concurrent duplicate assignments', async () => {
    const employee = await seedEmployee(env);
    const night = await seedPattern(env);
    const early = await seedPattern(env, '05:00', '13:00');
    await seedAssignment(env, employee, night, '2026-10-05');
    expect((await shifts(hrRequest(env, 'hr/shifts', { action: 'assign',
      assignments: [assignment(employee, early, '2026-10-06')] }))).status).toBe(409);
    const body = { action: 'assign', assignments: [assignment(employee, night, '2026-10-07')] };
    const concurrent = await Promise.all([shifts(hrRequest(env, 'hr/shifts', body)), shifts(hrRequest(env, 'hr/shifts', body))]);
    expect(concurrent.map(r => r.status).sort()).toEqual([200, 409]);
    const stored = await env.admin.query('SELECT id FROM app.shift_assignment WHERE employee_id=$1', [employee]);
    expect(stored.rows).toHaveLength(2);
  });

  it('versions change after cancellation and stale versions cannot write', async () => {
    const employee = await seedEmployee(env);
    const pattern = await seedPattern(env);
    const id = await seedAssignment(env, employee, pattern, '2026-10-08');
    const query = `hr/shift-capacity?starts_on=2026-10-08&ends_on=2026-10-08&shift_pattern_id=${pattern}`;
    const before = await (await capacity(hrRequest(env, query))).json();
    expect(before.items).toHaveLength(1);
    const cancellation = { action: 'cancel-assignment', id, row_version: 1, reason: 'Fixture cancellation' };
    expect((await shifts(hrRequest(env, 'hr/shifts', { ...cancellation, row_version: 2 }))).status).toBe(409);
    expect((await shifts(hrRequest(env, 'hr/shifts', cancellation))).status).toBe(200);
    const after = await capacity(hrRequest(env, query));
    expect(after.status).toBe(200);
    expect(await after.json()).toEqual({ items: [] });
  });

  it.each([
    'starts_on=2026-10-09&ends_on=2026-10-08', 'starts_on=2026-02-30&ends_on=2026-03-01',
    'starts_on=2026-01-01&ends_on=2027-01-02', 'starts_on=2026-10-01&ends_on=2026-10-01&shift_pattern_id=HQ',
    'starts_on=2026-10-01&starts_on=2026-10-02&ends_on=2026-10-02',
  ])('rejects malformed capacity query %s', async query => {
    expect((await capacity(hrRequest(env, `hr/shift-capacity?${query}`))).status).toBe(400);
  });
});
