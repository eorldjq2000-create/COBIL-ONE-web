import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupTestDb } from './fixtures/pgr3_0_fixture';
import {
  admin, api, documentBody, initDocuments, type DocumentEnv,
} from './fixtures/pgr4_0_fixture';

describe('PGR4-0: 같은 문서 잠금과 멱등', () => {
  let env: DocumentEnv;
  beforeAll(async () => { env = await initDocuments(); });
  afterAll(async () => { await cleanupTestDb(env?.testDbName); });

  it('같은 버전으로 PUT 2건을 동시에 보내면 한 건만 성공', async () => {
    const created = await api(env, 'create', documentBody(env, 1));
    expect(created.status).toBe(201);
    const id = created.json.header.id;
    const results = await Promise.all([1, 2].map((count) => api(env, 'replace', {
      row_version: 1, lines: documentBody(env, count).lines,
    }, { id })));
    expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
    const winner = results.find((result) => result.status === 200)!;
    const stored = await admin(env, (client) => client.query(
      'SELECT id FROM app.purchase_order_line WHERE purchase_order_id = $1 ORDER BY line_no', [id]
    ));
    expect(stored.rows.map((line) => line.id)).toEqual(winner.json.lines.map((line: any) => line.id));
    expect(Number(winner.json.header.row_version)).toBe(2);
  });

  it('동일 Idempotency-Key POST를 두 번 실행해도 문서는 한 개', async () => {
    const idemKey = randomUUID();
    const body = documentBody(env);
    const before = await admin(env, (client) => client.query('SELECT count(*)::int AS n FROM app.purchase_order'));
    const first = await api(env, 'create', body, { idemKey });
    const second = await api(env, 'create', body, { idemKey });
    expect(first.status).toBe(201);
    expect(second).toEqual(first);
    const after = await admin(env, (client) => client.query('SELECT count(*)::int AS n FROM app.purchase_order'));
    expect(after.rows[0].n - before.rows[0].n).toBe(1);
  });

  it('동일 Idempotency-Key의 동시 POST도 문서 한 개', async () => {
    const idemKey = randomUUID();
    const results = await Promise.all([0, 1].map(() => api(env, 'create', documentBody(env), { idemKey })));
    expect(results.map((result) => result.status)).toEqual([201, 201]);
    expect(results[0].json).toEqual(results[1].json);
    const count = await admin(env, (client) => client.query(
      'SELECT count(*)::int AS n FROM app.purchase_order_line WHERE purchase_order_id = $1',
      [results[0].json.header.id]
    ));
    expect(count.rows[0].n).toBe(3);
  });

  it('확정과 행 교체가 경합해도 한 건만 성공하고 확정 후 행은 불변', async () => {
    const created = await api(env, 'create', documentBody(env));
    expect(created.status).toBe(201);
    const id = created.json.header.id;
    const results = await Promise.all([
      api(env, 'confirm', { row_version: 1 }, { id }),
      api(env, 'replace', { row_version: 1, lines: documentBody(env).lines }, { id }),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
    if (results[1].status === 200) {
      expect((await api(env, 'confirm', { row_version: 2 }, { id })).status).toBe(200);
    }
    expect((await api(env, 'replace', { row_version: 3, lines: documentBody(env).lines }, { id })).status).toBe(409);
  });
});
