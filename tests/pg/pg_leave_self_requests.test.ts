import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as withdrawMine } from '../../src/app/api/v2/hr/me/leave-requests/[id]/cancel/route';
import { GET as listMine, POST as postMine } from '../../src/app/api/v2/hr/me/leave-requests/route';
import { readLeaveBalance } from '../../src/server/hr/leave/balance';
import { LEAVE_ACCRUAL_KEY } from '../../src/server/hr/leave/settings';
import { initDefaultResources } from '../../src/server/resources';
import {
  createLeaveEnv, destroyLeaveEnv, inRequest, seedLeaveEmployee, seedLegacyPolicy, seedSetting, seedStatutoryPolicies, type LeaveEnv,
} from './fixtures/pg_leave_accrual_fixture';
import { hrRequest } from './fixtures/w4_h_env';

describe('PGR159 본인 휴가 신청·조회·철회', () => {
  let env: LeaveEnv;
  let pol: { annual: string; monthly: string };
  let polB: { annual: string; monthly: string };
  let legacy: string;
  let self: string;
  let other: string;
  let firstId: string;

  const code = async (res: Response) => { const b = await res.json(); return b.error?.code ?? b.code; };
  const post = (body: unknown, o: { token?: string; company?: string; key?: string } = {}) =>
    postMine(hrRequest(env, 'hr/me/leave-requests', body, { token: env.deniedToken, ...o }));
  const list = (query = '') => listMine(hrRequest(env, `hr/me/leave-requests${query}`, undefined, { token: env.deniedToken }));
  const withdraw = (id: string) => withdrawMine(
    hrRequest(env, `hr/me/leave-requests/${id}/cancel`, {}, { token: env.deniedToken }), { params: Promise.resolve({ id }) });
  const count = async (table: 'leave_request' | 'leave_ledger') =>
    (await env.admin.query(`SELECT count(*)::int AS n FROM app.${table}`)).rows[0].n as number;
  const seedPolicy = async (policyCode: string, o: { validTo?: string; cancelled?: boolean } = {}) => {
    const id = crypto.randomUUID();
    await env.admin.query(`INSERT INTO app.leave_policy (id, company_id, branch_id, code, name, accrual_rule, valid_from, valid_to,
        cancelled_at, cancelled_by, cancel_reason) VALUES ($1, $2, NULL, $3, $3, '{}'::jsonb, '2020-01-01', $4, $5, $6, $7)`,
    [id, env.seed.companyAId, policyCode, o.validTo ?? null,
      ...(o.cancelled ? [new Date().toISOString(), env.seed.memberAId, '시험 취소'] : [null, null, null])]);
    return id;
  };
  const seedRequest = async (employeeId: string, status: string) => (await env.admin.query(`INSERT INTO app.leave_request
      (company_id, branch_id, document_no, employee_id, leave_policy_id, starts_on, ends_on, units, status)
      VALUES ($1, $2, $3, $4, $5, '2025-07-10', '2025-07-10', 1, $6) RETURNING id`,
  [env.seed.companyAId, env.seed.branchAId, `LR-${crypto.randomUUID()}`, employeeId, legacy, status])).rows[0].id as string;
  const stateOf = async (id: string) => (await env.admin.query(`SELECT status, cancelled_at IS NOT NULL AS cancelled
    FROM app.leave_request WHERE id = $1`, [id])).rows[0];

  beforeAll(async () => {
    initDefaultResources();
    env = await createLeaveEnv();
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'HIRE_DATE' }, '2020-01-01T00:00:00Z');
    pol = await seedStatutoryPolicies(env);
    polB = await seedStatutoryPolicies(env, env.seed.companyBId);
    legacy = await seedLegacyPolicy(env);
    self = await seedLeaveEmployee(env, { hiredOn: '2025-03-15', memberId: env.seed.memberNoPermId });
    other = await seedLeaveEmployee(env, { hiredOn: '2025-03-15' });
    await seedLeaveEmployee(env, { hiredOn: '2025-03-15', memberId: env.seed.memberBId, companyId: env.seed.companyBId });
  });
  afterAll(async () => { await destroyLeaveEnv(env); });

  it('신청: 201·SUBMITTED, 직원·지점·작성자는 서버 값, 번호 LR-연도-8자리, 같은 키 재요청은 행 1개, 대기 8시간', async () => {
    const before = await count('leave_request');
    const key = crypto.randomUUID();
    const body = { leave_policy_id: pol.monthly, starts_on: '2025-06-20', ends_on: '2025-06-20', units: '8' };
    const res = await post(body, { key });
    expect(res.status).toBe(201);
    const row = await res.json();
    expect(row).toMatchObject({ employee_id: self, branch_id: env.seed.branchAId, leave_policy_id: pol.monthly,
      starts_on: '2025-06-20', ends_on: '2025-06-20', units: '8.0000', status: 'SUBMITTED' });
    expect(row.document_no).toMatch(/^LR-2025-\d{8}$/);
    firstId = row.id;
    expect((await post(body, { key })).status).toBe(201);
    expect(await count('leave_request')).toBe(before + 1);
    expect((await env.admin.query('SELECT created_by, branch_id FROM app.leave_request WHERE id = $1', [row.id])).rows[0])
      .toEqual({ created_by: env.seed.memberNoPermId, branch_id: env.seed.branchAId });
    const balance = await inRequest(env, (c) => readLeaveBalance(c, env.seed.companyAId, self, '2025-06-20', '2025-06-20'));
    expect(balance.monthly).toMatchObject({ pending_hours: 8, available_hours: 16 });
  });

  it('신청 거부는 행 0: 본문 employee_id·branch_id·종료가 시작 앞·0시간 400, 관리자 전용 403, 지난·취소 정책 409, 하루 9시간 400, 잔여 부족 409, 직원 행 없음 404, 방식 끔 회사(B) 법정 409', async () => {
    const before = await count('leave_request');
    const day = { leave_policy_id: pol.monthly, starts_on: '2025-06-23', ends_on: '2025-06-23', units: '8' };
    const expectReject = async (res: Response, status: number, errorCode?: string) => {
      expect(res.status).toBe(status);
      if (errorCode) expect(await code(res)).toBe(errorCode);
    };
    await expectReject(await post({ ...day, employee_id: other }), 400);
    await expectReject(await post({ ...day, branch_id: env.seed.branchAId }), 400);
    await expectReject(await post({ ...day, ends_on: '2025-06-22' }), 400);
    await expectReject(await post({ ...day, units: '0' }), 400);
    await expectReject(await post({ ...day, leave_policy_id: await seedPolicy('UNEXCUSED_ABSENCE') }), 403, 'LEAVE_TYPE_NOT_REQUESTABLE');
    await expectReject(await post({ ...day, leave_policy_id: await seedPolicy(`OLD_${crypto.randomUUID()}`, { validTo: '2025-01-31' }) }), 409, 'INVALID_LEAVE_POLICY');
    await expectReject(await post({ ...day, leave_policy_id: await seedPolicy(`GONE_${crypto.randomUUID()}`, { cancelled: true }) }), 409, 'INVALID_LEAVE_POLICY');
    await expectReject(await post({ ...day, units: '9' }), 400, 'LEAVE_UNITS_INVALID');
    await expectReject(await post({ ...day, ends_on: '2025-06-25', units: '24' }), 409, 'LEAVE_BALANCE_INSUFFICIENT');
    await expectReject(await post(day, { token: env.token }), 404, 'EMPLOYEE_NOT_FOUND');
    await expectReject(await post({ ...day, leave_policy_id: polB.monthly }, { token: env.tokenB, company: env.seed.companyBId }), 409, 'INVALID_LEAVE_POLICY');
    expect(await count('leave_request')).toBe(before);
    expect(await count('leave_ledger')).toBe(0);
  });

  it('조회: 내 신청만 최근 순, 모르는 쿼리 400', async () => {
    const res1 = await post({ leave_policy_id: legacy, starts_on: '2025-07-01', ends_on: '2025-07-01', units: '1.5' });
    expect(res1.status).toBe(201);
    const latest = (await res1.json()).id as string;
    await seedRequest(other, 'SUBMITTED');
    const res = await list();
    expect(res.status).toBe(200);
    const rows = (await res.json()).rows as { id: string; units: string; status: string; cancelled: boolean }[];
    expect(rows.map((r) => r.id)).toEqual([latest, firstId]);
    expect(rows[0]).toMatchObject({ units: '1.5000', status: 'SUBMITTED', cancelled: false });
    expect((await list('?foo=1')).status).toBe(400);
  });

  it('철회: 내 SUBMITTED 만 CANCELLED, 남의 것·없는 것·uuid 아님 404, 승인된 것 409 INVALID_STATE — 원장 0', async () => {
    const mine = await post({ leave_policy_id: legacy, starts_on: '2025-07-03', ends_on: '2025-07-03', units: '2' });
    const id = (await mine.json()).id as string;
    const res = await withdraw(id);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id, status: 'CANCELLED' });
    expect(await stateOf(id)).toMatchObject({ status: 'CANCELLED', cancelled: false });
    const theirs = await seedRequest(other, 'SUBMITTED');
    expect((await withdraw(theirs)).status).toBe(404);
    expect((await withdraw(crypto.randomUUID())).status).toBe(404);
    expect((await withdraw('not-a-uuid')).status).toBe(404);
    expect(await stateOf(theirs)).toMatchObject({ status: 'SUBMITTED' });
    const approved = await seedRequest(self, 'APPROVED');
    const denied = await withdraw(approved);
    expect([denied.status, await code(denied)]).toEqual([409, 'INVALID_STATE']);
    expect(await stateOf(approved)).toMatchObject({ status: 'APPROVED' });
    expect(await count('leave_ledger')).toBe(0);
  });
});
