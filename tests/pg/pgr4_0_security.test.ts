import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupTestDb } from './fixtures/pgr3_0_fixture';
import {
  api, documentBody, initDocuments, snapshot, type DocumentEnv,
} from './fixtures/pgr4_0_fixture';

describe('PGR4-0: 입력·권한·테넌트 거부', () => {
  let env: DocumentEnv;
  let id: string;
  beforeAll(async () => {
    env = await initDocuments();
    const created = await api(env, 'create', documentBody(env));
    expect(created.status, JSON.stringify(created.json)).toBe(201);
    id = created.json.header.id;
  });
  afterAll(async () => { await cleanupTestDb(env?.testDbName); });

  it.each(['create', 'replace', 'confirm'] as const)('%s 권한 없는 멤버는 403, 쓰기 0', async (action) => {
    const before = await snapshot(env);
    const body = action === 'create' ? documentBody(env) : action === 'replace'
      ? { row_version: 1, lines: documentBody(env).lines } : { row_version: 1 };
    const result = await api(env, action, body, { id, token: env.tokenDenied });
    expect(result.status).toBe(403);
    expect(await snapshot(env)).toEqual(before);
  });

  it.each(['replace', 'confirm'] as const)('다른 회사 문서 %s는 404, 쓰기 0', async (action) => {
    const before = await snapshot(env);
    const body = action === 'replace' ? { row_version: 1, lines: documentBody(env).lines } : { row_version: 1 };
    expect((await api(env, action, body, { id: env.otherId })).status).toBe(404);
    expect(await snapshot(env)).toEqual(before);
  });

  it.each(['company_id', 'purchase_order_id', 'id', 'line_no', 'branch_id', 'created_by'])('행의 %s 주입은 생성·교체 400', async (column) => {
    const before = await snapshot(env);
    const body = documentBody(env);
    Object.assign(body.lines[0], { [column]: column === 'line_no' ? 42 : randomUUID() });
    expect((await api(env, 'create', body)).status).toBe(400);
    expect((await api(env, 'replace', { row_version: 1, lines: body.lines }, { id })).status).toBe(400);
    expect(await snapshot(env)).toEqual(before);
  });

  it.each(['company_id', 'id', 'status', 'document_no'])('머리글 %s 주입 400', async (column) => {
    const before = await snapshot(env);
    const body = documentBody(env);
    Object.assign(body.header, { [column]: randomUUID() });
    expect((await api(env, 'create', body)).status).toBe(400);
    expect(await snapshot(env)).toEqual(before);
  });

  it.each([null, {}, { header: null, lines: [] }, { header: {}, lines: null }])('잘못된 생성 본문 거부 %j', async (body) => {
    expect((await api(env, 'create', body)).status).toBe(400);
  });

  it.each([null, 0, -1, 1.5, '1', ' ', 9007199254740992])('잘못된 row_version %j 거부', async (row_version) => {
    expect((await api(env, 'replace', { row_version, lines: documentBody(env).lines }, { id })).status).toBe(400);
    expect((await api(env, 'confirm', { row_version }, { id })).status).toBe(400);
  });

  it('확정의 옛 버전은 409, 미등록 이름·잘못된 id는 404', async () => {
    const stale = await api(env, 'confirm', { row_version: 2 }, { id });
    expect(stale.status).toBe(409);
    expect(stale.json.error.code).toBe('VERSION_CONFLICT');
    for (const doc of ['missing', 'Purchase-orders', 'purchase-orders%2Cother']) {
      expect((await api(env, 'create', documentBody(env), { doc })).status).toBe(404);
    }
    expect((await api(env, 'confirm', { row_version: 1 }, { id: 'not-a-uuid' })).status).toBe(404);
    expect((await api(env, 'replace', { row_version: 1, lines: documentBody(env).lines }, { id: randomUUID() })).status).toBe(404);
  });
});
