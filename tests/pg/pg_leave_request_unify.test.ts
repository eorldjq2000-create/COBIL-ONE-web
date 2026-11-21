import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GET as listMine, POST as postMine } from '../../src/app/api/v2/hr/me/leave-requests/route';
import { PATCH as patchResource } from '../../src/app/api/v2/r/[resource]/[id]/route';
import { POST as transitionResource } from '../../src/app/api/v2/r/[resource]/[id]/transition/route';
import { POST as createResource } from '../../src/app/api/v2/r/[resource]/route';
import { readRequestablePolicies } from '../../src/server/hr/leave/balance';
import { LEAVE_ACCRUAL_KEY } from '../../src/server/hr/leave/settings';
import { initDefaultResources } from '../../src/server/resources';
import {
  createLeaveEnv, destroyLeaveEnv, inRequest, seedBranch, seedLeaveEmployee, seedLegacyPolicy, seedSetting, seedStatutoryPolicies,
  type LeaveEnv,
} from './fixtures/pg_leave_accrual_fixture';
import { hrRequest } from './fixtures/w4_h_env';

describe('PGR165 휴가 신청 규칙 하나로', () => {
  let env: LeaveEnv;
  let pol: { annual: string; monthly: string };
  let legacy: string;
  let branch2: string;
  let self: string;

  const code = async (res: Response) => { const b = await res.json(); return b.error?.code ?? b.code; };
  const count = async () => (await env.admin.query('SELECT count(*)::int AS n FROM app.leave_request')).rows[0].n as number;
  const seedPolicy = async (policyCode: string, o: { validFrom?: string; validTo?: string; branchId?: string } = {}) => {
    const id = crypto.randomUUID();
    await env.admin.query(`INSERT INTO app.leave_policy (id, company_id, branch_id, code, name, accrual_rule, valid_from, valid_to)
      VALUES ($1, $2, $3, $4, $4, '{}'::jsonb, $5, $6)`,
    [id, env.seed.companyAId, o.branchId ?? null, policyCode, o.validFrom ?? '2020-01-01', o.validTo ?? null]);
    return id;
  };
  const seedRequest = async (employeeId: string, policyId: string, status: string, cancelled = false) => (await env.admin.query(
    `INSERT INTO app.leave_request (company_id, branch_id, document_no, employee_id, leave_policy_id, starts_on, ends_on, units, status,
       cancelled_at, cancelled_by, cancel_reason)
     VALUES ($1, $2, $3, $4, $5, '2025-06-20', '2025-06-20', 2, $6, $7, $8, $9) RETURNING id`,
    [env.seed.companyAId, env.seed.branchAId, `LR-${crypto.randomUUID()}`, employeeId, policyId, status,
      ...(cancelled ? [new Date().toISOString(), env.seed.memberAId, '시험 취소'] : [null, null, null])])).rows[0].id as string;
  const move = (id: string, from: string, to: string) => transitionResource(
    hrRequest(env, `r/leave-requests/${id}/transition`, { from, to }), { params: Promise.resolve({ resource: 'leave-requests', id }) });
  const statusOf = async (id: string) => (await env.admin.query('SELECT status FROM app.leave_request WHERE id = $1', [id])).rows[0].status;
  const post = (body: unknown) => postMine(hrRequest(env, 'hr/me/leave-requests', body, { token: env.deniedToken }));

  beforeAll(async () => {
    initDefaultResources();
    env = await createLeaveEnv();
    branch2 = await seedBranch(env, 'BR_U2');
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'HIRE_DATE' }, '2020-01-01T00:00:00Z');
    pol = await seedStatutoryPolicies(env);
    legacy = await seedLegacyPolicy(env);
    self = await seedLeaveEmployee(env, { hiredOn: '2025-03-15', memberId: env.seed.memberNoPermId });
  });
  afterAll(async () => { await destroyLeaveEnv(env); });

  it('범용 생성은 남의 직원 본문이든 아니든 405 CREATE_NOT_ALLOWED, 행 0', async () => {
    const before = await count();
    const body = { employee_id: self, leave_policy_id: legacy, starts_on: '2025-06-20', ends_on: '2025-06-20', units: '2' };
    const res = await createResource(hrRequest(env, 'r/leave-requests', body), { params: Promise.resolve({ resource: 'leave-requests' }) });
    expect([res.status, await code(res)]).toEqual([405, 'CREATE_NOT_ALLOWED']);
    expect(await count()).toBe(before);
  });

  it('범용 수정은 DRAFT 라도 405 METHOD_NOT_ALLOWED, 값 그대로', async () => {
    const id = await seedRequest(self, legacy, 'DRAFT');
    const res = await patchResource(hrRequest(env, `r/leave-requests/${id}`, { row_version: 1, units: '1' }, { method: 'PATCH' }),
      { params: Promise.resolve({ resource: 'leave-requests', id }) });
    expect([res.status, await code(res)]).toEqual([405, 'METHOD_NOT_ALLOWED']);
    expect((await env.admin.query('SELECT units::text AS u FROM app.leave_request WHERE id = $1', [id])).rows[0].u).toBe('2.0000');
  });

  it('범용 DRAFT→SUBMITTED 도 본인 신청과 같은 정책 검사: 관리자 전용 403, 지난·시작 전·다른 지점 정책 409, 상태 DRAFT 그대로, 유효 비법정은 200', async () => {
    const cases: [string, number, string][] = [
      [await seedPolicy('UNEXCUSED_ABSENCE'), 403, 'LEAVE_TYPE_NOT_REQUESTABLE'],
      [await seedPolicy(`OLD_${crypto.randomUUID()}`, { validTo: '2025-01-31' }), 409, 'INVALID_LEAVE_POLICY'],
      [await seedPolicy(`FUT_${crypto.randomUUID()}`, { validFrom: '2025-07-01' }), 409, 'INVALID_LEAVE_POLICY'],
      [await seedPolicy(`BR2_${crypto.randomUUID()}`, { branchId: branch2 }), 409, 'INVALID_LEAVE_POLICY'],
    ];
    for (const [policyId, status, errorCode] of cases) {
      const id = await seedRequest(self, policyId, 'DRAFT');
      const res = await move(id, 'DRAFT', 'SUBMITTED');
      expect([res.status, await code(res)], errorCode).toEqual([status, errorCode]);
      expect(await statusOf(id)).toBe('DRAFT');
    }
    const ok = await seedRequest(self, legacy, 'DRAFT');
    expect((await move(ok, 'DRAFT', 'SUBMITTED')).status).toBe(200);
    expect(await statusOf(ok)).toBe('SUBMITTED');
  });

  it('본인 신청 모양 오류는 코드 있는 400·행 0: 종료가 시작 앞 LEAVE_RANGE_INVALID, 0시간·하루 24시간 초과 LEAVE_UNITS_INVALID, 이틀 48시간은 201', async () => {
    const before = await count();
    const one = { leave_policy_id: legacy, starts_on: '2025-06-23', ends_on: '2025-06-23', units: '8' };
    const reject = async (body: unknown, errorCode: string) => {
      const res = await post(body);
      expect([res.status, await code(res)], errorCode).toEqual([400, errorCode]);
    };
    await reject({ ...one, ends_on: '2025-06-22' }, 'LEAVE_RANGE_INVALID');
    await reject({ ...one, units: '0' }, 'LEAVE_UNITS_INVALID');
    await reject({ ...one, units: '25' }, 'LEAVE_UNITS_INVALID');
    expect(await count()).toBe(before);
    expect((await post({ ...one, ends_on: '2025-06-24', units: '48' })).status).toBe(201);
    expect(await count()).toBe(before + 1);
  });

  it('본인 목록 display_status: 철회 WITHDRAWN, 취소(cancelled_at) CANCELLED, 나머지는 status 그대로 — 옛 status·cancelled 칸도 남는다', async () => {
    const want: [string, boolean, string][] = [
      ['SUBMITTED', false, 'SUBMITTED'], ['APPROVED', false, 'APPROVED'], ['REJECTED', false, 'REJECTED'],
      ['CANCELLED', false, 'WITHDRAWN'], ['APPROVED', true, 'CANCELLED'], ['SUBMITTED', true, 'CANCELLED'],
    ];
    const ids: string[] = [];
    for (const [status, cancelled] of want) ids.push(await seedRequest(self, legacy, status, cancelled));
    const res = await listMine(hrRequest(env, 'hr/me/leave-requests', undefined, { token: env.deniedToken }));
    expect(res.status).toBe(200);
    const rows = (await res.json()).rows as { id: string; status: string; cancelled: boolean; display_status: string }[];
    want.forEach(([status, cancelled, display], i) => {
      expect(rows.find((r) => r.id === ids[i]), display).toMatchObject({ status, cancelled, display_status: display });
    });
  });

  it('신청 가능 정책 목록도 같은 규칙: asOf 하루 기준 기간·지점·유형, 방식 OFF 면 법정 빠짐', async () => {
    const future = await seedPolicy(`FUT2_${crypto.randomUUID()}`, { validFrom: '2025-07-01' });
    const other = await seedPolicy(`BR2B_${crypto.randomUUID()}`, { branchId: branch2 });
    const adminOnly = await seedPolicy('UNEXCUSED_ABSENCE', { validFrom: '2020-01-02' });
    const ids = async (mode: 'HIRE_DATE' | 'OFF') => (await inRequest(env,
      (c) => readRequestablePolicies(c, env.seed.companyAId, self, '2025-06-20', mode))).map((p) => p.id);
    const on = await ids('HIRE_DATE');
    expect(on).toEqual(expect.arrayContaining([pol.annual, pol.monthly, legacy]));
    for (const id of [future, other, adminOnly]) expect(on).not.toContain(id);
    const off = await ids('OFF');
    expect(off).toContain(legacy);
    expect(off).not.toContain(pol.monthly);
    expect(off).not.toContain(pol.annual);
  });
});
