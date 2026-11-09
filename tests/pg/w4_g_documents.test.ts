import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { POST as createVersionRoute } from '../../src/app/api/v2/groupware/documents/[id]/versions/route';
import { initR8Db, cleanupR8Db, R8Env } from './fixtures/pgr3_8_seed';
import { createTestToken } from './fixtures/pgr3_0_fixture';
import { Client } from 'pg';
import { adminConfig } from './fixtures/pgr3_0_fixture';

describe('W4 G-S: 전자문서 버전 동시성 및 RLS 격리 검증', () => {
  let env: R8Env;
  let tokenA: string;
  let tokenB: string;
  let coA: string;
  let coB: string;
  let docId: string;
  let fileA1: string;
  let fileA2: string;
  let fileB: string;
  let unavailFile: string;

  beforeAll(async () => {
    env = await initR8Db();
    coA = env.seed.companyAId;
    coB = env.seed.companyBId;
    tokenA = await createTestToken(env.seed.userAId);
    tokenB = await createTestToken(env.seed.userBId);

    docId = crypto.randomUUID();
    fileA1 = crypto.randomUUID();
    fileA2 = crypto.randomUUID();
    fileB = crypto.randomUUID();
    unavailFile = crypto.randomUUID();

    const c = new Client({ ...adminConfig, database: env.testDbName });
    await c.connect();

    // 1. 회사 A의 문서 생성 (current_version = 1)
    await c.query(
      `INSERT INTO app.doc_document (id, company_id, folder_id, document_no, title, current_version, status)
       VALUES ($1, $2, $3, 'DOC-2026-001', '설계문서', 1, 'ACTIVE')`,
      [docId, coA, env.ids.folder]
    );

    // 2. 회사 A의 파일 객체 (AVAILABLE)
    await c.query(
      `INSERT INTO app.file_object (id, company_id, bucket, object_key, original_name, mime_type, size_bytes, status)
       VALUES ($1, $2, 'docs', 'k1.pdf', 'k1.pdf', 'application/pdf', 1024, 'AVAILABLE'),
              ($3, $2, 'docs', 'k2.pdf', 'k2.pdf', 'application/pdf', 2048, 'AVAILABLE')`,
      [fileA1, coA, fileA2]
    );

    // 3. 회사 A의 미완료 파일 객체 (PENDING_UPLOAD)
    await c.query(
      `INSERT INTO app.file_object (id, company_id, bucket, object_key, original_name, mime_type, size_bytes, status)
       VALUES ($1, $2, 'docs', 'pending.pdf', 'pending.pdf', 'application/pdf', 512, 'PENDING_UPLOAD')`,
      [unavailFile, coA]
    );

    // 4. 회사 B의 파일 객체
    await c.query(
      `INSERT INTO app.file_object (id, company_id, bucket, object_key, original_name, mime_type, size_bytes, status)
       VALUES ($1, $2, 'docs', 'b.pdf', 'b.pdf', 'application/pdf', 1024, 'AVAILABLE')`,
      [fileB, coB]
    );

    await c.end();
  });

  afterAll(async () => {
    await cleanupR8Db(env?.testDbName);
  });

  function makeReq(
    doc: string,
    token: string,
    co: string,
    body: Record<string, unknown>,
    idemKey?: string
  ): Request {
    return new Request(`http://localhost/api/v2/groupware/documents/${doc}/versions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
        'x-company-id': co,
        'idempotency-key': idemKey ?? crypto.randomUUID(),
      },
      body: JSON.stringify(body),
    });
  }

  it('동일 current_version(1)을 전제로 한 동시/순차 요청 시 하나만 성공하고 나머지는 충돌(409)', async () => {
    const p1 = createVersionRoute(
      makeReq(docId, tokenA, coA, {
        file_object_id: fileA1,
        expected_version: 1,
        change_summary: '동시 버전 1',
      }),
      { params: Promise.resolve({ id: docId }) }
    );

    const p2 = createVersionRoute(
      makeReq(docId, tokenA, coA, {
        file_object_id: fileA2,
        expected_version: 1,
        change_summary: '동시 버전 2',
      }),
      { params: Promise.resolve({ id: docId }) }
    );

    const [res1, res2] = await Promise.all([p1, p2]);
    const statuses = [res1.status, res2.status].sort();

    // 한 번 성공(201), 한 번 충돌(409)
    expect(statuses).toEqual([201, 409]);

    const succRes = res1.status === 201 ? res1 : res2;
    const body = await succRes.json();
    expect(body.version_no).toBe(2);
  });

  it('사용 불가능한 파일(PENDING_UPLOAD)은 400 거부', async () => {
    const res = await createVersionRoute(
      makeReq(docId, tokenA, coA, {
        file_object_id: unavailFile,
        change_summary: '실패해야함',
      }),
      { params: Promise.resolve({ id: docId }) }
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe('BAD_REQUEST');
  });

  it('타사(Company B) 파일은 등록 불가(404)', async () => {
    const res = await createVersionRoute(
      makeReq(docId, tokenA, coA, {
        file_object_id: fileB,
        change_summary: '타사 파일 도용 시도',
      }),
      { params: Promise.resolve({ id: docId }) }
    );
    expect(res.status).toBe(404);
  });

  it('타사 사용자가 회사 A 문서에 버전 추가 시도 시 접근 차단(403 또는 404)', async () => {
    const res = await createVersionRoute(
      makeReq(docId, tokenB, coB, {
        file_object_id: fileB,
        change_summary: '타사 문서 침범 시도',
      }),
      { params: Promise.resolve({ id: docId }) }
    );
    expect([403, 404]).toContain(res.status);
  });
});
