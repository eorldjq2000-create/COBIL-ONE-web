import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as runRoute } from '../../src/app/api/v2/engines/attendance/run/route';
import { POST as cancelResource } from '../../src/app/api/v2/r/[resource]/[id]/cancel/route';
import { POST as transitionResource } from '../../src/app/api/v2/r/[resource]/[id]/transition/route';
import { GET as listResource } from '../../src/app/api/v2/r/[resource]/route';
import { readLeaveBalance } from '../../src/server/hr/leave/balance';
import { LEAVE_ACCRUAL_KEY } from '../../src/server/hr/leave/settings';
import { initDefaultResources } from '../../src/server/resources';
import {
  createLeaveEnv, destroyLeaveEnv, inRequest, seedBranch, seedLeaveEmployee, seedLedger, seedLegacyPolicy, seedSetting,
  seedStatutoryPolicies, type LeaveEnv,
} from './fixtures/pg_leave_accrual_fixture';
import { hrRequest } from './fixtures/w4_h_env';

type Opt = { token?: string; company?: string; branch?: string; key?: string };

describe('PGR158 법정 연차 신청 규칙', () => {
  let env: LeaveEnv;
  let pol: { annual: string; monthly: string };
  let polB: { annual: string; monthly: string };
  let legacy: string;
  let branch2: string;

  const code = async (res: Response) => { const b = await res.json(); return b.error?.code ?? b.code; };
  const lockMonth = (month: string, moduleType: string) => env.admin.query(`INSERT INTO app.module_closing_lock
    (id, company_id, branch_id, module_type, lock_year_month, is_locked) VALUES ($1, $2, NULL, $3, $4, true)`,
  [crypto.randomUUID(), env.seed.companyAId, moduleType, month]);
  const newEmployee = () => seedLeaveEmployee(env, { hiredOn: '2025-03-15' });
  const seedRequest = async (employeeId: string, policyId: string, startsOn: string, endsOn: string, units: string, status: string,
    o: { branchId?: string | null; companyId?: string } = {}) => (await env.admin.query(`INSERT INTO app.leave_request
      (company_id, branch_id, document_no, employee_id, leave_policy_id, starts_on, ends_on, units, status)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
  [o.companyId ?? env.seed.companyAId, o.branchId === undefined ? env.seed.branchAId : o.branchId, `LR-${crypto.randomUUID()}`,
    employeeId, policyId, startsOn, endsOn, units, status])).rows[0].id as string;
  const move = (id: string, from: string, to: string, o: Opt = {}) => transitionResource(
    hrRequest(env, `r/leave-requests/${id}/transition`, { from, to }, o), { params: Promise.resolve({ resource: 'leave-requests', id }) });
  const cancel = (id: string, reason: string, o: Opt = {}) => cancelResource(
    hrRequest(env, `r/leave-requests/${id}/cancel`, { reason }, o), { params: Promise.resolve({ resource: 'leave-requests', id }) });
  const stateOf = async (id: string) => (await env.admin.query(`SELECT status, cancelled_at IS NOT NULL AS cancelled
    FROM app.leave_request WHERE id = $1`, [id])).rows[0];
  const ledgerOf = async (requestId: string) => (await env.admin.query(`SELECT id, event_type, units::text AS units,
      to_char(event_date, 'YYYY-MM-DD') AS event_date, reversal_of_id, idempotency_key, branch_id, leave_policy_id, source_type, reason
    FROM app.leave_ledger WHERE source_id = $1 ORDER BY created_at, id`, [requestId])).rows;
  const ledgerCount = async () => (await env.admin.query('SELECT count(*)::int AS n FROM app.leave_ledger')).rows[0].n as number;
  const monthly = async (employeeId: string, asOf: string) =>
    (await inRequest(env, (c) => readLeaveBalance(c, env.seed.companyAId, employeeId, asOf, asOf))).monthly;

  beforeAll(async () => {
    initDefaultResources();
    env = await createLeaveEnv();
    branch2 = await seedBranch(env, 'BR_G2');
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'HIRE_DATE' }, '2020-01-01T00:00:00Z');
    pol = await seedStatutoryPolicies(env);
    polB = await seedStatutoryPolicies(env, env.seed.companyBId);
    legacy = await seedLegacyPolicy(env);
    await lockMonth('2025-09-01', 'ATTENDANCE');
  });
  afterAll(async () => { await destroyLeaveEnv(env); });

  it('제출: 단위·창·마감·잔여 위반은 400/409·상태 DRAFT·원장 그대로, 방식 끔 회사(B) 법정은 409, 잔여 딱 맞음·비법정은 200', async () => {
    const emp = await newEmployee();
    const before = await ledgerCount();
    const cases: [string, string, string, string, number, string][] = [
      [pol.monthly, '2025-06-20', '2025-06-20', '4.5', 400, 'LEAVE_UNITS_INVALID'],
      [pol.monthly, '2025-06-20', '2025-06-20', '9', 400, 'LEAVE_UNITS_INVALID'],
      [pol.monthly, '2025-06-23', '2025-06-24', '12', 400, 'LEAVE_UNITS_INVALID'],
      [pol.monthly, '2025-06-23', '2025-06-24', '24', 400, 'LEAVE_UNITS_INVALID'],
      [pol.monthly, '2026-03-13', '2026-03-16', '16', 409, 'LEAVE_CROSSES_GRANT_PERIOD'],
      [pol.annual, '2025-06-20', '2025-06-20', '8', 409, 'LEAVE_CROSSES_GRANT_PERIOD'],
      [pol.monthly, '2025-09-10', '2025-09-10', '8', 409, 'LEAVE_PERIOD_CLOSED'],
      [pol.monthly, '2025-06-23', '2025-06-26', '32', 409, 'LEAVE_BALANCE_INSUFFICIENT'],
    ];
    for (const [policyId, startsOn, endsOn, units, status, errorCode] of cases) {
      const id = await seedRequest(emp, policyId, startsOn, endsOn, units, 'DRAFT');
      const res = await move(id, 'DRAFT', 'SUBMITTED');
      expect([res.status, await code(res)], `${startsOn} ${units}`).toEqual([status, errorCode]);
      expect(await stateOf(id)).toMatchObject({ status: 'DRAFT', cancelled: false });
    }
    const empB = await seedLeaveEmployee(env, { hiredOn: '2025-03-15', companyId: env.seed.companyBId });
    const idB = await seedRequest(empB, polB.monthly, '2025-06-20', '2025-06-20', '8', 'DRAFT', { companyId: env.seed.companyBId, branchId: null });
    const resB = await move(idB, 'DRAFT', 'SUBMITTED', { token: env.tokenB, company: env.seed.companyBId });
    expect([resB.status, await code(resB)]).toEqual([409, 'INVALID_LEAVE_POLICY']);
    expect(await stateOf(idB)).toMatchObject({ status: 'DRAFT' });
    const ok = await seedRequest(emp, pol.monthly, '2025-06-23', '2025-06-25', '24', 'DRAFT');
    expect((await move(ok, 'DRAFT', 'SUBMITTED')).status).toBe(200);
    expect(await stateOf(ok)).toMatchObject({ status: 'SUBMITTED' });
    expect(await monthly(emp, '2025-06-23')).toMatchObject({ balance_hours: 24, pending_hours: 24, available_hours: 0 });
    const old = await seedRequest(emp, legacy, '2025-09-10', '2025-09-10', '1.2500', 'DRAFT');
    expect((await move(old, 'DRAFT', 'SUBMITTED')).status).toBe(200);
    expect(await ledgerCount()).toBe(before);
  });

  it('승인: 법정은 같은 트랜잭션에서 USE 1행(−units·키 attendance:leave)·잔여 감소, 다시 승인 409, 이어서 근태 run 은 0행', async () => {
    const emp = await newEmployee();
    const id = await seedRequest(emp, pol.monthly, '2025-06-20', '2025-06-20', '8', 'SUBMITTED');
    const res = await move(id, 'SUBMITTED', 'APPROVED');
    expect(res.status).toBe(200);
    expect((await res.json()).status).toBe('APPROVED');
    const rows = await ledgerOf(id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ event_type: 'USE', units: '-8.0000', event_date: '2025-06-20', reversal_of_id: null,
      idempotency_key: `attendance:leave:${id}`, branch_id: env.seed.branchAId, leave_policy_id: pol.monthly,
      source_type: 'LEAVE_REQUEST', reason: null });
    expect(await monthly(emp, '2025-06-20')).toMatchObject({ allocated_hours: 24, used_hours: 8, balance_hours: 16, pending_hours: 0 });
    const again = await move(id, 'SUBMITTED', 'APPROVED');
    expect([again.status, await code(again)]).toEqual([409, 'INVALID_STATE']);
    const run = await runRoute(hrRequest(env, 'engines/attendance/run', { starts_on: '2025-06-20', ends_on: '2025-06-20', employee_id: emp }));
    expect(run.status).toBe(200);
    expect(await run.json()).toMatchObject({ written_leave_entries: 0 });
    expect(await ledgerOf(id)).toHaveLength(1);
  });

  it('승인 거부: 마감 월·지점 불일치(다른 지점·지점 없음)·창 넘김 409, 권한 없음 403, 남의 회사 404 — 상태 SUBMITTED·원장 0', async () => {
    const emp = await newEmployee();
    const cases: [string, string, string, string | null, string][] = [
      ['2025-09-10', '2025-09-10', '8', env.seed.branchAId, 'LEAVE_PERIOD_CLOSED'],
      ['2025-06-20', '2025-06-20', '8', branch2, 'LEAVE_SCOPE_MISMATCH'],
      ['2025-06-20', '2025-06-20', '8', null, 'LEAVE_SCOPE_MISMATCH'],
      ['2026-03-13', '2026-03-16', '16', env.seed.branchAId, 'LEAVE_CROSSES_GRANT_PERIOD'],
    ];
    for (const [startsOn, endsOn, units, branchId, errorCode] of cases) {
      const id = await seedRequest(emp, pol.monthly, startsOn, endsOn, units, 'SUBMITTED', { branchId });
      const res = await move(id, 'SUBMITTED', 'APPROVED');
      expect([res.status, await code(res)], `${startsOn} ${branchId}`).toEqual([409, errorCode]);
      expect(await stateOf(id)).toMatchObject({ status: 'SUBMITTED', cancelled: false });
      expect(await ledgerOf(id)).toHaveLength(0);
    }
    const id = await seedRequest(emp, pol.monthly, '2025-06-20', '2025-06-20', '8', 'SUBMITTED');
    expect((await move(id, 'SUBMITTED', 'APPROVED', { token: env.deniedToken, branch: env.seed.branchAId })).status).toBe(403);
    expect((await move(id, 'SUBMITTED', 'APPROVED', { token: env.tokenB, company: env.seed.companyBId })).status).toBe(404);
    expect(await stateOf(id)).toMatchObject({ status: 'SUBMITTED' });
    expect(await ledgerOf(id)).toHaveLength(0);
  });

  it('승인: 다른 SUBMITTED 는 막지 않고, 승인분 잔여를 넘으면 409·원장 0, 비법정 승인은 원장 0행(근태 run 몫)', async () => {
    const emp = await newEmployee();
    const a = await seedRequest(emp, pol.monthly, '2025-06-23', '2025-06-24', '16', 'SUBMITTED');
    const b = await seedRequest(emp, pol.monthly, '2025-06-25', '2025-06-26', '16', 'SUBMITTED');
    expect((await move(a, 'SUBMITTED', 'APPROVED')).status).toBe(200);
    const res = await move(b, 'SUBMITTED', 'APPROVED');
    expect([res.status, await code(res)]).toEqual([409, 'LEAVE_BALANCE_INSUFFICIENT']);
    expect(await stateOf(b)).toMatchObject({ status: 'SUBMITTED' });
    expect(await ledgerOf(b)).toHaveLength(0);
    expect(await monthly(emp, '2025-06-23')).toMatchObject({ used_hours: 16, balance_hours: 8, pending_hours: 16, available_hours: -8 });
    const old = await seedRequest(emp, legacy, '2025-06-30', '2025-06-30', '1.0000', 'SUBMITTED');
    expect((await move(old, 'SUBMITTED', 'APPROVED')).status).toBe(200);
    expect(await ledgerOf(old)).toHaveLength(0);
  });

  it('승인 휴가 취소: 역분개 +units 1행(키 reversal:USE id·사유)·잔여 복구, 같은 키 재요청 200·새 키 409, 남의 회사 404·권한 없음 403 — 행 2', async () => {
    const emp = await newEmployee();
    const id = await seedRequest(emp, pol.monthly, '2025-06-20', '2025-06-20', '8', 'SUBMITTED');
    expect((await move(id, 'SUBMITTED', 'APPROVED')).status).toBe(200);
    expect((await cancel(id, '남의 회사', { token: env.tokenB, company: env.seed.companyBId })).status).toBe(404);
    expect((await cancel(id, '권한 없음', { token: env.deniedToken, branch: env.seed.branchAId })).status).toBe(403);
    expect(await ledgerOf(id)).toHaveLength(1);
    const key = crypto.randomUUID();
    const res = await cancel(id, '일정 변경', { key });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id, status: 'APPROVED', cancel_reason: '일정 변경' });
    const rows = await ledgerOf(id);
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ event_type: 'USE', units: '8.0000', event_date: '2025-06-20', reversal_of_id: rows[0].id,
      idempotency_key: `reversal:${rows[0].id}`, branch_id: env.seed.branchAId, leave_policy_id: pol.monthly,
      source_type: 'LEAVE_REQUEST', reason: '일정 변경' });
    expect(await monthly(emp, '2025-06-20')).toMatchObject({ used_hours: 0, balance_hours: 24 });
    expect((await cancel(id, '일정 변경', { key })).status).toBe(200);
    const again = await cancel(id, '다시 취소');
    expect([again.status, await code(again)]).toEqual([409, 'ALREADY_CANCELLED']);
    expect(await ledgerOf(id)).toHaveLength(2);
    const list = await listResource(hrRequest(env, `r/leave-ledgers?source_id=${id}`), { params: Promise.resolve({ resource: 'leave-ledgers' }) });
    expect(list.status).toBe(200);
    const listed = (await list.json()).rows as { reason: string | null }[];
    expect(listed).toHaveLength(2);
    expect(listed.map((r) => r.reason)).toEqual(expect.arrayContaining([null, '일정 변경']));
  });

  it('취소 거부: 마감 월은 409 LEAVE_PERIOD_CLOSED·역분개 0·미취소, 비법정 게시 휴가는 409 그대로, USE 없는 법정 제출 건은 200·원장 0', async () => {
    const emp = await newEmployee();
    const id = await seedRequest(emp, pol.monthly, '2025-10-15', '2025-10-15', '8', 'SUBMITTED');
    expect((await move(id, 'SUBMITTED', 'APPROVED')).status).toBe(200);
    await lockMonth('2025-10-01', 'PAYROLL');
    const closed = await cancel(id, '마감 뒤 취소');
    expect([closed.status, await code(closed)]).toEqual([409, 'LEAVE_PERIOD_CLOSED']);
    expect(await ledgerOf(id)).toHaveLength(1);
    expect(await stateOf(id)).toMatchObject({ status: 'APPROVED', cancelled: false });
    const old = await seedRequest(emp, legacy, '2025-06-30', '2025-06-30', '1.0000', 'APPROVED');
    await seedLedger(env, { employeeId: emp, policyId: legacy, eventType: 'USE', units: '-1.0000', eventDate: '2025-06-30',
      sourceType: 'LEAVE_REQUEST', sourceId: old });
    const posted = await cancel(old, '게시 휴가 취소');
    expect([posted.status, await code(posted)]).toEqual([409, 'CONFLICT']);
    expect(await ledgerOf(old)).toHaveLength(1);
    expect(await stateOf(old)).toMatchObject({ status: 'APPROVED', cancelled: false });
    const sub = await seedRequest(emp, pol.monthly, '2025-06-20', '2025-06-20', '8', 'SUBMITTED');
    expect((await cancel(sub, '제출 철회')).status).toBe(200);
    expect(await ledgerOf(sub)).toHaveLength(0);
    expect(await stateOf(sub)).toMatchObject({ status: 'SUBMITTED', cancelled: true });
  });
});
