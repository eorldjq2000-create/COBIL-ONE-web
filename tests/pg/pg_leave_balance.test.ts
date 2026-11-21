import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GET as getMine } from '../../src/app/api/v2/hr/me/leave-balance/route';
import { GET as getAdmin } from '../../src/app/api/v2/hr/leave-balance/route';
import { readLeaveBalance } from '../../src/server/hr/leave/balance';
import { readLedgerBalances } from '../../src/server/hr/leave/ledgerBalances';
import { LEAVE_ACCRUAL_KEY } from '../../src/server/hr/leave/settings';
import { initDefaultResources } from '../../src/server/resources';
import {
  createLeaveEnv, destroyLeaveEnv, inRequest, seedBranch, seedContract, seedLeaveEmployee, seedLedger, seedSetting,
  seedStatutoryPolicies, type LeaveEnv,
} from './fixtures/pg_leave_accrual_fixture';
import { hrRequest } from './fixtures/w4_h_env';

describe('PGR155 연차 잔여 조회', () => {
  let env: LeaveEnv;
  let pol: { annual: string; monthly: string };
  let branch2: string;
  let self: string;
  beforeAll(async () => {
    initDefaultResources();
    env = await createLeaveEnv();
    branch2 = await seedBranch(env, 'BR_A2');
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'HIRE_DATE' }, '2020-01-01T00:00:00Z');
    pol = await seedStatutoryPolicies(env);
    self = await seedLeaveEmployee(env, { hiredOn: '2025-03-15', memberId: env.seed.memberNoPermId });
  });
  afterAll(async () => { await destroyLeaveEnv(env); });

  const code = async (res: Response) => { const b = await res.json(); return b.error?.code ?? b.code; };
  const read = (employeeId: string, asOf: string, today = asOf, branchId: string | null = null) =>
    inRequest(env, (c) => readLeaveBalance(c, env.seed.companyAId, employeeId, asOf, today), { branchId });
  const seedAccrual = async (employeeId: string, grantDate: string, hours: number, branchId: string | null) => {
    const r = await env.admin.query(`INSERT INTO app.leave_entitlement_check (company_id, branch_id, employee_id, leave_policy_id,
      basis, grant_date, expire_date, granted_hours) VALUES ($1, $2, $3, $4, 'MONTHLY_ACCRUAL', $5, '2026-03-14', $6) RETURNING id`,
    [env.seed.companyAId, branchId, employeeId, pol.monthly, grantDate, hours]);
    await seedLedger(env, { employeeId, policyId: pol.monthly, eventType: 'ACCRUAL', units: String(hours), eventDate: grantDate,
      branchId, sourceType: 'ENTITLEMENT_CHECK', sourceId: r.rows[0].id });
  };
  const seedRequest = (employeeId: string, startsOn: string, units: number, status: string, cancelled = false) =>
    env.admin.query(`INSERT INTO app.leave_request (company_id, branch_id, document_no, employee_id, leave_policy_id, starts_on,
      ends_on, units, status, cancelled_at, cancelled_by, cancel_reason) VALUES ($1, $2, $3, $4, $5, $6, $6, $7, $8, $9, $10, $11)`,
    [env.seed.companyAId, env.seed.branchAId, `LR-${crypto.randomUUID()}`, employeeId, pol.monthly, startsOn, units, status,
      ...(cancelled ? [new Date().toISOString(), env.seed.memberAId, '시험 취소'] : [null, null, null])]);
  const writes = async () => (await env.admin.query(`SELECT (SELECT count(*) FROM app.leave_ledger)::int
    + (SELECT count(*) FROM app.leave_entitlement_check)::int + (SELECT count(*) FROM app.leave_request)::int AS n`)).rows[0].n as number;

  it('본인 GET: 권한 없는 직원도 200·자기 것만, policies 에 법정 정책, 모르는 쿼리·틀린 날짜 400, 직원 행 없으면 404', async () => {
    const res = await getMine(hrRequest(env, 'hr/me/leave-balance?as_of=2025-06-20', undefined, { token: env.deniedToken }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ employee_id: self, as_of: '2025-06-20', mode: 'HIRE_DATE', hired_on: '2025-03-15' });
    expect(body.monthly).toMatchObject({
      policy_id: pol.monthly, allocated_hours: 24, balance_hours: 24, period_start: '2025-03-15', period_end: '2026-03-14' });
    expect(body.annual).toMatchObject({ policy_id: pol.annual, allocated_hours: 0, period_start: null, period_end: null });
    expect(body.policies.map((p: { id: string }) => p.id)).toEqual(expect.arrayContaining([pol.annual, pol.monthly]));
    for (const q of [`employee_id=${self}`, 'foo=1', 'as_of=2025-02-30']) {
      expect((await getMine(hrRequest(env, `hr/me/leave-balance?${q}`, undefined, { token: env.deniedToken }))).status).toBe(400);
    }
    const none = await getMine(hrRequest(env, 'hr/me/leave-balance', undefined, { token: env.token }));
    expect([none.status, await code(none)]).toEqual([404, 'EMPLOYEE_NOT_FOUND']);
  });

  it('관리자 GET: read 없으면 403, 지점 권한자는 다른 지점 직원 404·같은 지점 200, 남의 회사 직원 404, 쓰기 0', async () => {
    const before = await writes();
    const other = await seedLeaveEmployee(env, { hiredOn: '2025-03-15', branchId: branch2 });
    const foreign = await seedLeaveEmployee(env, { hiredOn: '2025-03-15', companyId: env.seed.companyBId });
    const get = (id: string, o: { token?: string; branch?: string; company?: string } = {}) =>
      getAdmin(hrRequest(env, `hr/leave-balance?employee_id=${id}&as_of=2025-06-20`, undefined, o));
    const branchOnly = { token: env.deniedToken, branch: env.seed.branchAId };
    expect((await get(self, branchOnly)).status).toBe(403);
    await env.admin.query(`INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, scope_id,
      valid_from) VALUES ($1, $2, $3, 'read', 'leave_ledger', 'BRANCH', $4, clock_timestamp() - interval '1 hour')`,
    [crypto.randomUUID(), env.seed.companyAId, env.seed.memberNoPermId, env.seed.branchAId]);
    const hidden = await get(other, branchOnly);
    expect([hidden.status, await code(hidden)]).toEqual([404, 'EMPLOYEE_NOT_FOUND']);
    const ok = await get(self, branchOnly);
    expect(ok.status).toBe(200);
    const body = await ok.json();
    expect(body).toMatchObject({ employee_id: self, monthly: { allocated_hours: 24 } });
    expect(body).not.toHaveProperty('policies');
    expect((await get(foreign)).status).toBe(404);
    expect((await get(other, { token: env.tokenB, company: env.seed.companyBId })).status).toBe(404);
    expect((await get(self, { token: env.deniedToken })).status).toBe(403);
    expect(await writes()).toBe(before);
  });

  it('지점을 옮긴 직원의 옛 지점 발생·사용·조정도 합산한다(지점 범위 요청이어도)', async () => {
    const e = await seedLeaveEmployee(env, { hiredOn: '2025-03-15' });
    await seedAccrual(e, '2025-04-15', 8, branch2);
    await seedLedger(env, { employeeId: e, policyId: pol.monthly, eventType: 'USE', units: '-4', eventDate: '2025-05-01',
      branchId: branch2, sourceType: 'LEAVE_REQUEST' });
    await env.admin.query(`INSERT INTO app.leave_ledger (company_id, branch_id, employee_id, leave_policy_id, event_date, units,
      event_type, source_type, source_id, idempotency_key, reason) VALUES ($1, $2, $3, $4, '2025-05-02', 8, 'ADJUST', 'HR_ADJUST', $5, $6, '시험 조정')`,
    [env.seed.companyAId, branch2, e, pol.monthly, crypto.randomUUID(), crypto.randomUUID()]);
    const b = await read(e, '2025-06-20', '2025-06-20', env.seed.branchAId);
    expect(b.monthly).toMatchObject({ allocated_hours: 24, adjusted_hours: 8, used_hours: 4, balance_hours: 28, available_hours: 28 });
    expect(b.grants.map((g) => [g.grant_date, g.status, g.mismatch])).toEqual([
      ['2025-04-15', 'FINAL', false], ['2025-05-15', 'PROJECTED', false], ['2025-06-15', 'PROJECTED', false]]);
    expect(b.mismatch).toBe(false);
  });

  it('미래 as_of 연차는 PROJECTED 로 allocated 에 들고, TERMINATED 는 계산 부여가 없고, last_day·출처·contract_expired 가 있다', async () => {
    const f = await seedLeaveEmployee(env, { hiredOn: '2025-03-15' });
    const fut = await read(f, '2026-03-15', '2025-06-20');
    expect(fut.annual).toMatchObject({ allocated_hours: 120, period_start: '2026-03-15', period_end: '2027-03-14' });
    expect(fut.grants).toContainEqual(expect.objectContaining({
      bucket: 'ANNUAL', grant_date: '2026-03-15', hours: 120, status: 'PROJECTED', mismatch: false }));
    const t = await seedLeaveEmployee(env, { hiredOn: '2025-03-15', status: 'TERMINATED', terminatedOn: '2025-12-31' });
    const term = await read(t, '2025-06-20');
    expect(term).toMatchObject({ last_day: '2025-12-31', last_day_source: 'TERMINATED_ON', contract_expired: false, grants: [] });
    expect(term.monthly?.allocated_hours).toBe(0);
    const k = await seedLeaveEmployee(env, { hiredOn: '2025-03-15' });
    await seedContract(env, k, { startsOn: '2025-03-15', endsOn: '2026-03-14' });
    expect(await read(k, '2026-03-14')).toMatchObject({ last_day: '2026-03-14', last_day_source: 'CONTRACT', contract_expired: false });
    expect(await read(k, '2026-03-15', '2026-03-16'))
      .toMatchObject({ contract_expired: true, annual: { allocated_hours: 0, period_start: null } });
  });

  it('available = balance − pending: 취소된 SUBMITTED·APPROVED·창 밖 신청은 pending 이 아니다', async () => {
    const p = await seedLeaveEmployee(env, { hiredOn: '2025-03-15' });
    await seedRequest(p, '2025-06-01', 4, 'SUBMITTED');
    await seedRequest(p, '2025-06-02', 8, 'SUBMITTED', true);
    await seedRequest(p, '2025-06-03', 8, 'APPROVED');
    await seedRequest(p, '2026-04-01', 8, 'SUBMITTED');
    expect((await read(p, '2025-06-20')).monthly)
      .toMatchObject({ pending_hours: 4, used_hours: 0, balance_hours: 24, available_hours: 20 });
  });

  it('저장 부여 시간이 계산과 다르거나 계산에 없는 날이면 그 부여와 응답에 mismatch:true, 잔여는 저장값', async () => {
    const m = await seedLeaveEmployee(env, { hiredOn: '2025-03-15' });
    await seedAccrual(m, '2025-04-15', 4, env.seed.branchAId);
    await seedAccrual(m, '2025-04-20', 8, env.seed.branchAId);
    const b = await read(m, '2025-06-20');
    expect(b.mismatch).toBe(true);
    expect(b.grants.filter((g) => g.status === 'FINAL').map((g) => [g.grant_date, g.hours, g.mismatch]))
      .toEqual([['2025-04-15', 4, true], ['2025-04-20', 8, true]]);
    expect(b.monthly?.allocated_hours).toBe(28);
  });

  it('모드 OFF 회사: 버킷 null·grants 빈 배열, policies 에 법정 정책·관리자 전용 유형이 없다', async () => {
    const polB = await seedStatutoryPolicies(env, env.seed.companyBId);
    const legacy = crypto.randomUUID();
    const strike = crypto.randomUUID();
    await env.admin.query(`INSERT INTO app.leave_policy (id, company_id, branch_id, code, name, accrual_rule, valid_from, valid_to) VALUES
      ($1, $3, NULL, 'LEGACY_B', '경조사', '{}'::jsonb, '2020-01-01', NULL), ($2, $3, NULL, 'STRIKE_EXCLUDED', '쟁의', '{}'::jsonb, '2020-01-01', NULL)`,
    [legacy, strike, env.seed.companyBId]);
    await seedLeaveEmployee(env, { hiredOn: '2025-03-15', companyId: env.seed.companyBId, memberId: env.seed.memberBId });
    const res = await getMine(hrRequest(env, 'hr/me/leave-balance?as_of=2025-06-20', undefined,
      { token: env.tokenB, company: env.seed.companyBId }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ mode: 'OFF', monthly: null, annual: null, grants: [], mismatch: false });
    const ids = body.policies.map((p: { id: string }) => p.id);
    expect(ids).toContain(legacy);
    for (const hiddenId of [strike, polB.annual, polB.monthly]) expect(ids).not.toContain(hiddenId);
  });

  it('PGR171 취소된 원장 행은 잔여에서 빠지고, 근태 엔진 잔여는 법정 정책에서 연차 잔여와 같은 숫자다', async () => {
    const e = await seedLeaveEmployee(env, { hiredOn: '2025-03-15' });
    await seedAccrual(e, '2025-04-15', 8, env.seed.branchAId);
    await seedLedger(env, { employeeId: e, policyId: pol.monthly, eventType: 'USE', units: '-4', eventDate: '2025-05-01',
      branchId: env.seed.branchAId, sourceType: 'LEAVE_REQUEST' });
    await env.admin.query(`INSERT INTO app.leave_ledger (company_id, branch_id, employee_id, leave_policy_id, event_date, units,
      event_type, source_type, source_id, idempotency_key, reason, cancelled_at, cancelled_by, cancel_reason)
      VALUES ($1, $7, $2, $3, '2025-05-02', -2, 'ADJUST', 'HR_ADJUST', $4, $5, '시험 조정', now(), $6, '시험 취소')`,
    [env.seed.companyAId, e, pol.monthly, crypto.randomUUID(), crypto.randomUUID(), env.seed.memberAId, env.seed.branchAId]);
    const b = await read(e, '2025-06-20');
    expect(b.monthly).toMatchObject({ allocated_hours: 24, adjusted_hours: 0, used_hours: 4, balance_hours: 20 });
    const rows = await inRequest(env, (c) => readLedgerBalances(c, env.seed.companyAId, null, { employee_id: e, as_of: '2025-06-20' }));
    expect(rows).toEqual([{ leave_policy_id: pol.monthly, balance_units: '20.0000' }]);
  });
});
