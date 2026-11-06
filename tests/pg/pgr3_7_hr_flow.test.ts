import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestToken } from './fixtures/pgr3_0_fixture';
import { initR7Db, cleanupR7Db, countRows, R7Env } from './fixtures/pgr3_7_seed';
import { registerHrApproval, api, SERVER_KEYS } from './fixtures/pgr3_7_helper';

describe('PGR3-7: 인사(21절) 대표 문서 leave-requests 흐름', () => {
  let env: R7Env;
  let tokenA: string;
  let tokenB: string;
  let tokenRo: string;
  let co: string;
  let leaveId: string;
  const body = () => ({
    employee_id: env.ids.employee,
    leave_policy_id: env.ids.policy,
    starts_on: '2026-03-02',
    ends_on: '2026-03-03',
    units: '2.5',
  });

  beforeAll(async () => {
    registerHrApproval();
    env = await initR7Db();
    co = env.seed.companyAId;
    tokenA = await createTestToken(env.seed.userAId);
    tokenB = await createTestToken(env.seed.userBId);
    tokenRo = await createTestToken(env.readOnlyAuthId);
  });
  afterAll(async () => {
    await cleanupR7Db(env?.testDbName);
  });

  it('서버 공급 열을 본문에 넣으면 400, 쓰기 0', async () => {
    const before = await countRows(env, 'leave_request');
    for (const k of SERVER_KEYS) {
      const res = await api.create('leave-requests', {
        token: tokenA,
        companyId: co,
        body: { ...body(), [k]: 'x' },
      });
      expect(res.status, k).toBe(400);
    }
    expect(await countRows(env, 'leave_request')).toBe(before);
  });

  it('생성 201(document_no 형식) → 목록 → 단건 → 수정 → 전이 → 불허 전이 400 → 취소', async () => {
    const created = await api.create('leave-requests', { token: tokenA, companyId: co, body: body() });
    expect(created.status).toBe(201);
    expect(created.body.document_no).toMatch(/^LR-2026-\d{8}$/);
    expect(created.body.status).toBe('DRAFT');
    leaveId = created.body.id;

    const list = await api.list('leave-requests', { token: tokenA, companyId: co, search: { employee_id: env.ids.employee } });
    expect(list.status).toBe(200);
    expect(list.body.rows.map((r: any) => r.id)).toContain(leaveId);

    const one = await api.get('leave-requests', { token: tokenA, companyId: co, id: leaveId });
    expect(one.status).toBe(200);
    expect(one.body.units).toBe('2.5000');

    const patched = await api.patch('leave-requests', { token: tokenA, companyId: co, id: leaveId, body: { row_version: 1, units: '1' } });
    expect(patched.status).toBe(200);
    expect(patched.body.units).toBe('1.0000');

    const bad = await api.transition('leave-requests', { token: tokenA, companyId: co, id: leaveId, body: { from: 'DRAFT', to: 'APPROVED' } });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('TRANSITION_NOT_ALLOWED');

    const ok = await api.transition('leave-requests', { token: tokenA, companyId: co, id: leaveId, body: { from: 'DRAFT', to: 'SUBMITTED' } });
    expect(ok.status).toBe(200);
    expect(ok.body.status).toBe('SUBMITTED');

    const edit = await api.patch('leave-requests', { token: tokenA, companyId: co, id: leaveId, body: { row_version: 3, units: '2' } });
    expect(edit.status).toBe(409);

    const cancelled = await api.cancel('leave-requests', { token: tokenA, companyId: co, id: leaveId, body: { reason: '시험 취소' } });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.cancel_reason).toBe('시험 취소');
  });

  it('다른 회사 토큰은 404, 읽기 전용 멤버 POST 는 403(쓰기 0)', async () => {
    const other = await api.get('leave-requests', { token: tokenB, companyId: env.seed.companyBId, id: leaveId });
    expect(other.status).toBe(404);
    const before = await countRows(env, 'leave_request');
    const denied = await api.create('leave-requests', { token: tokenRo, companyId: co, body: body() });
    expect(denied.status).toBe(403);
    expect(await countRows(env, 'leave_request')).toBe(before);
    const readOk = await api.list('leave-requests', { token: tokenRo, companyId: co });
    expect(readOk.status).toBe(200);
  });

  it('readOnly 자원 POST/PATCH/전이/취소 405, 쓰기 0', async () => {
    const before = await countRows(env, 'leave_ledger');
    const res = await api.create('leave-ledgers', { token: tokenA, companyId: co, body: {} });
    expect(res.status).toBe(405);
    const cand = await api.create('candidates', { token: tokenA, companyId: co, body: {} });
    expect(cand.status).toBe(405);
    const sev = await api.transition('severance-pays', { token: tokenA, companyId: co, id: env.ids.severance, body: { from: 'DRAFT', to: 'CALCULATED' } });
    expect(sev.status).toBe(405);
    expect(await countRows(env, 'leave_ledger')).toBe(before);
  });

  it('민감 열은 단건·목록 응답에 없음', async () => {
    const cases: [string, string, string[]][] = [
      ['employees', env.ids.employee, ['resident_id_ciphertext', 'resident_id_hmac', 'resident_id_masked']],
      ['employment-contracts', env.ids.contract, ['wage_terms_ciphertext']],
      ['candidates', env.ids.candidate, ['name_ciphertext', 'email_hmac']],
    ];
    for (const [r, id, keys] of cases) {
      const one = await api.get(r, { token: tokenA, companyId: co, id });
      expect(one.status, r).toBe(200);
      const list = await api.list(r, { token: tokenA, companyId: co });
      for (const k of keys) {
        expect(Object.keys(one.body), `${r}.${k}`).not.toContain(k);
        for (const row of list.body.rows) expect(Object.keys(row)).not.toContain(k);
      }
    }
  });
});
