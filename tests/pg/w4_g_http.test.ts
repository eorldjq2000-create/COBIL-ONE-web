import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { POST as taskActRoute } from '../../src/app/api/v2/groupware/tasks/[id]/act/route';
import { initR8Db, cleanupR8Db, R8Env } from './fixtures/pgr3_8_seed';
import { createTestToken } from './fixtures/pgr3_0_fixture';
import { Client } from 'pg';
import { adminConfig } from './fixtures/pgr3_0_fixture';

describe('W4 G-S: HTTP 프로토콜·멱등성·보안 가드라인 종합 검증', () => {
  let env: R8Env;
  let tokenA: string;
  let coA: string;
  let taskId: string;

  beforeAll(async () => {
    env = await initR8Db();
    coA = env.seed.companyAId;
    tokenA = await createTestToken(env.seed.userAId);
    taskId = crypto.randomUUID();

    const c = new Client({ ...adminConfig, database: env.testDbName });
    await c.connect();
    await c.query(
      `INSERT INTO app.collaboration_task (id, company_id, title, status)
       VALUES ($1, $2, 'HTTP 멱등성 검증 작업', 'TODO')`,
      [taskId, coA]
    );
    await c.end();
  });

  afterAll(async () => {
    await cleanupR8Db(env?.testDbName);
  });

  it('인증 토큰 누락 시 401 UNAUTHORIZED 반환', async () => {
    const req = new Request(`http://localhost/api/v2/groupware/tasks/${taskId}/act`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-company-id': coA,
        'idempotency-key': crypto.randomUUID(),
      },
      body: JSON.stringify({ action: 'START' }),
    });

    const res = await taskActRoute(req, { params: Promise.resolve({ id: taskId }) });
    expect(res.status).toBe(401);
  });

  it('회사 식별자(x-company-id) 누락 시 400 BAD_REQUEST 반환', async () => {
    const req = new Request(`http://localhost/api/v2/groupware/tasks/${taskId}/act`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${tokenA}`,
        'idempotency-key': crypto.randomUUID(),
      },
      body: JSON.stringify({ action: 'START' }),
    });

    const res = await taskActRoute(req, { params: Promise.resolve({ id: taskId }) });
    expect(res.status).toBe(400);
  });

  it('쓰기(POST) 요청에 Idempotency-Key 누락 시 400 반환', async () => {
    const req = new Request(`http://localhost/api/v2/groupware/tasks/${taskId}/act`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${tokenA}`,
        'x-company-id': coA,
      },
      body: JSON.stringify({ action: 'START' }),
    });

    const res = await taskActRoute(req, { params: Promise.resolve({ id: taskId }) });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
  });

  it('올바르지 않은 JSON 본문 전송 시 400 INVALID_JSON 반환', async () => {
    const req = new Request(`http://localhost/api/v2/groupware/tasks/${taskId}/act`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${tokenA}`,
        'x-company-id': coA,
        'idempotency-key': crypto.randomUUID(),
      },
      body: 'INVALID_JSON_BODY{{{',
    });

    const res = await taskActRoute(req, { params: Promise.resolve({ id: taskId }) });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe('INVALID_JSON');
  });

  it('동일 Idempotency-Key 재요청 시 캐시된 결과 반환 및 서로 다른 본문은 409 CONFLICT', async () => {
    const idemKey = `idem-${crypto.randomUUID()}`;

    // 1. 첫 요청
    const req1 = new Request(`http://localhost/api/v2/groupware/tasks/${taskId}/act`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${tokenA}`,
        'x-company-id': coA,
        'idempotency-key': idemKey,
      },
      body: JSON.stringify({ action: 'START' }),
    });
    const res1 = await taskActRoute(req1, { params: Promise.resolve({ id: taskId }) });
    expect(res1.status).toBe(200);

    // 2. 동일 Idempotency-Key + 동일 본문 재요청 -> 캐시된 성공 결과 반환
    const req2 = new Request(`http://localhost/api/v2/groupware/tasks/${taskId}/act`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${tokenA}`,
        'x-company-id': coA,
        'idempotency-key': idemKey,
      },
      body: JSON.stringify({ action: 'START' }),
    });
    const res2 = await taskActRoute(req2, { params: Promise.resolve({ id: taskId }) });
    expect(res2.status).toBe(200);

    // 3. 동일 Idempotency-Key + 서로 다른 본문 -> 409 CONFLICT
    const reqConflict = new Request(`http://localhost/api/v2/groupware/tasks/${taskId}/act`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${tokenA}`,
        'x-company-id': coA,
        'idempotency-key': idemKey,
      },
      body: JSON.stringify({ action: 'COMPLETE' }),
    });
    const resConflict = await taskActRoute(reqConflict, { params: Promise.resolve({ id: taskId }) });
    expect(resConflict.status).toBe(409);
  });
});
