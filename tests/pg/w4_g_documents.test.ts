import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { POST as createVersionRoute } from '../../src/app/api/v2/groupware/documents/[id]/versions/route';
import { POST as resourcePost } from '../../src/app/api/v2/r/[resource]/route';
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
  let inactiveDocId: string;
  let fileA1: string;
  let fileA2: string;
  let fileZero: string;
  let fileB: string;
  let unavailFile: string;

  beforeAll(async () => {
    env = await initR8Db();
    coA = env.seed.companyAId;
    coB = env.seed.companyBId;
    tokenA = await createTestToken(env.seed.userAId);
    tokenB = await createTestToken(env.seed.userBId);

    docId = crypto.randomUUID();
    inactiveDocId = crypto.randomUUID();
    const inactiveFolderId = crypto.randomUUID();
    fileA1 = crypto.randomUUID();
    fileA2 = crypto.randomUUID();
    fileZero = crypto.randomUUID();
    fileB = crypto.randomUUID();
    unavailFile = crypto.randomUUID();

    const c = new Client({ ...adminConfig, database: env.testDbName });
    await c.connect();

    // 1. 활성 폴더 및 문서 생성
    await c.query(
      `INSERT INTO app.doc_document (id, company_id, folder_id, document_no, title, current_version, status)
       VALUES ($1, $2, $3, 'DOC-2026-001', '설계문서', 1, 'ACTIVE')`,
      [docId, coA, env.ids.folder]
    );

    // 2. 비활성 폴더 및 문서 생성
    await c.query(
      `INSERT INTO app.doc_folder (id, company_id, folder_name, folder_path, status)
       VALUES ($1, $2, '보관폴더', '/archived', 'ARCHIVED')`,
      [inactiveFolderId, coA]
    );
    await c.query(
      `INSERT INTO app.doc_document (id, company_id, folder_id, document_no, title, current_version, status)
       VALUES ($1, $2, $3, 'DOC-2026-ARCH', '보관문서', 1, 'ACTIVE')`,
      [inactiveDocId, coA, inactiveFolderId]
    );

    // 3. 정상/0바이트/미완료/타사 파일 시드
    await c.query(
      `INSERT INTO app.file_object (id, company_id, bucket, object_key, original_name, mime_type, size_bytes, status)
       VALUES ($1, $2, 'docs', 'k1.pdf', 'k1.pdf', 'application/pdf', 1024, 'AVAILABLE'),
              ($3, $2, 'docs', 'k2.pdf', 'k2.pdf', 'application/pdf', 2048, 'AVAILABLE'),
              ($4, $2, 'docs', 'zero.pdf', 'zero.pdf', 'application/pdf', 0, 'AVAILABLE'),
              ($5, $2, 'docs', 'pending.pdf', 'pending.pdf', 'application/pdf', 512, 'PENDING_UPLOAD'),
              ($6, $7, 'docs', 'b.pdf', 'b.pdf', 'application/pdf', 1024, 'AVAILABLE')`,
      [fileA1, coA, fileA2, fileZero, unavailFile, fileB, coB]
    );

    await c.end();
  });

  afterAll(async () => {
    await cleanupR8Db(env?.testDbName);
  });

  function makeReq(doc: string, token: string, co: string, body: Record<string, unknown>, idemKey?: string): Request {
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
      makeReq(docId, tokenA, coA, { file_object_id: fileA1, expected_version: 1, change_summary: '동시 버전 1' }),
      { params: Promise.resolve({ id: docId }) }
    );
    const p2 = createVersionRoute(
      makeReq(docId, tokenA, coA, { file_object_id: fileA2, expected_version: 1, change_summary: '동시 버전 2' }),
      { params: Promise.resolve({ id: docId }) }
    );

    const [res1, res2] = await Promise.all([p1, p2]);
    expect([res1.status, res2.status].sort()).toEqual([201, 409]);

    const succRes = res1.status === 201 ? res1 : res2;
    expect((await succRes.json()).version_no).toBe(2);
  });

  it('사용 불가능한 파일(PENDING_UPLOAD) 및 0바이트 파일은 400 거부', async () => {
    const resPending = await createVersionRoute(
      makeReq(docId, tokenA, coA, { file_object_id: unavailFile }),
      { params: Promise.resolve({ id: docId }) }
    );
    expect(resPending.status).toBe(400);

    const resZero = await createVersionRoute(
      makeReq(docId, tokenA, coA, { file_object_id: fileZero }),
      { params: Promise.resolve({ id: docId }) }
    );
    expect(resZero.status).toBe(400);
  });

  it('비활성 폴더 문서 접근 시 403 거부 (폴더 ACL)', async () => {
    const res = await createVersionRoute(
      makeReq(inactiveDocId, tokenA, coA, { file_object_id: fileA2 }),
      { params: Promise.resolve({ id: inactiveDocId }) }
    );
    expect(res.status).toBe(403);
  });

  it('타사(Company B) 파일 및 타사 문서 침범 시 404/403 차단', async () => {
    const res1 = await createVersionRoute(
      makeReq(docId, tokenA, coA, { file_object_id: fileB }),
      { params: Promise.resolve({ id: docId }) }
    );
    expect(res1.status).toBe(404);

    const res2 = await createVersionRoute(
      makeReq(docId, tokenB, coB, { file_object_id: fileB }),
      { params: Promise.resolve({ id: docId }) }
    );
    expect([403, 404]).toContain(res2.status);
  });

  it('should create folder, create document, and upload version via /api/v2/groupware/documents/[id]/versions', async () => {
    const fReq = new Request('http://localhost/api/v2/r/doc-folders', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenA}`, 'x-company-id': coA, 'idempotency-key': crypto.randomUUID() },
      body: JSON.stringify({ parent_id: null, folder_name: '신규 폴더', folder_path: `/f-${crypto.randomUUID()}` }),
    });
    const folderRes = await resourcePost(fReq, { params: Promise.resolve({ resource: 'doc-folders' }) });
    expect(folderRes.status).toBe(201);
    const folderBody = await folderRes.json();

    const dReq = new Request('http://localhost/api/v2/r/doc-documents', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenA}`, 'x-company-id': coA, 'idempotency-key': crypto.randomUUID() },
      body: JSON.stringify({ folder_id: folderBody.id, title: '신규 문서' }),
    });
    const docRes = await resourcePost(dReq, { params: Promise.resolve({ resource: 'doc-documents' }) });
    expect(docRes.status).toBe(201);
    const docBody = await docRes.json();

    const vReq = makeReq(docBody.id, tokenA, coA, { file_object_id: fileA1, expected_version: 1, change_summary: '초기 버전' });
    const versionRes = await createVersionRoute(vReq, { params: Promise.resolve({ id: docBody.id }) });
    expect(versionRes.status).toBe(201);
    const versionBody = await versionRes.json();
    expect(versionBody.version_no).toBe(2);
  });
});
