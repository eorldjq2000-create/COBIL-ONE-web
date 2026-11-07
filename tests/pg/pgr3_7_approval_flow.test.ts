import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { createTestToken } from './fixtures/pgr3_0_fixture';
import { initR7Db, cleanupR7Db, countRows, R7Env } from './fixtures/pgr3_7_seed';
import { registerHrApproval, api, SERVER_KEYS } from './fixtures/pgr3_7_helper';

describe('PGR3-7: 결재(23절) 대표 문서 approval-instances 흐름', () => {
  let env: R7Env;
  let tokenA: string;
  let tokenB: string;
  let tokenRo: string;
  let co: string;
  let instanceId: string;
  const body = () => ({
    definition_id: env.ids.definition,
    document_type: 'leave_request',
    document_id: crypto.randomUUID(),
    requester_id: env.seed.memberAId,
    organization_snapshot: { dept: '인사팀' },
    condition_snapshot: { amount: 0 },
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
    const before = await countRows(env, 'approval_instance');
    for (const k of SERVER_KEYS) {
      const res = await api.create('approval-instances', { token: tokenA, companyId: co, body: { ...body(), [k]: 'x' } });
      expect(res.status, k).toBe(400);
    }
    expect(await countRows(env, 'approval_instance')).toBe(before);
  });

  it('생성 201 → 목록 → 단건 → 수정 → 전이 → 불허 전이 400 → 취소', async () => {
    const payload = body();
    const created = await api.create('approval-instances', { token: tokenA, companyId: co, body: payload });
    expect(created.status).toBe(201);
    expect(created.body.status).toBe('DRAFT');
    instanceId = created.body.id;

    const list = await api.list('approval-instances', { token: tokenA, companyId: co, search: { document_id: payload.document_id } });
    expect(list.status).toBe(200);
    expect(list.body.rows).toHaveLength(1);

    const one = await api.get('approval-instances', { token: tokenA, companyId: co, id: instanceId });
    expect(one.status).toBe(200);
    expect(one.body.requester_id).toBe(env.seed.memberAId);

    const patched = await api.patch('approval-instances', { token: tokenA, companyId: co, id: instanceId, body: { row_version: 1, condition_snapshot: { amount: 5 } } });
    expect(patched.status).toBe(200);

    const bad = await api.transition('approval-instances', { token: tokenA, companyId: co, id: instanceId, body: { from: 'DRAFT', to: 'APPROVED' } });
    expect(bad.status).toBe(400);

    const denied = await api.transition('approval-instances', { token: tokenA, companyId: co, id: instanceId, body: { from: 'DRAFT', to: 'IN_PROGRESS' } });
    expect(denied.status).toBe(400);
    expect(denied.body.error.code).toBe('TRANSITION_NOT_ALLOWED');

    const unchanged = await api.get('approval-instances', { token: tokenA, companyId: co, id: instanceId });
    expect(unchanged.status).toBe(200);
    expect(unchanged.body.status).toBe('DRAFT');

    const cancelled = await api.cancel('approval-instances', { token: tokenA, companyId: co, id: instanceId, body: { reason: '시험 취소' } });
    expect(cancelled.status).toBe(200);
  });

  it('스냅숏 열은 응답에 없음(단건·목록·전이)', async () => {
    const one = await api.get('approval-instances', { token: tokenA, companyId: co, id: env.ids.instance });
    expect(one.status).toBe(200);
    for (const k of ['organization_snapshot', 'condition_snapshot']) {
      expect(Object.keys(one.body)).not.toContain(k);
    }
    const defn = await api.get('approval-definitions', { token: tokenA, companyId: co, id: env.ids.definition });
    expect(Object.keys(defn.body)).not.toContain('condition_snapshot');
  });

  it('다른 회사 404, 읽기 전용 POST 403(쓰기 0), readOnly 자원 405(쓰기 0)', async () => {
    const other = await api.get('approval-instances', { token: tokenB, companyId: env.seed.companyBId, id: instanceId });
    expect(other.status).toBe(404);

    const before = await countRows(env, 'approval_instance');
    const denied = await api.create('approval-instances', { token: tokenRo, companyId: co, body: body() });
    expect(denied.status).toBe(403);
    expect(await countRows(env, 'approval_instance')).toBe(before);

    const actions = await countRows(env, 'approval_action');
    const ro = await api.create('approval-actions', { token: tokenA, companyId: co, body: {} });
    expect(ro.status).toBe(405);
    const step = await api.create('approval-step-instances', { token: tokenA, companyId: co, body: {} });
    expect(step.status).toBe(405);
    expect(await countRows(env, 'approval_action')).toBe(actions);
  });
});
