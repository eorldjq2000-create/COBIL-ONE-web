import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  initTestDb,
  cleanupTestDb,
  createTestToken,
  makeReq,
  TestEnv,
  adminConfig,
} from './fixtures/pgr3_0_fixture';
import { POST as executeRoute } from '../../src/app/api/v2/destruction-jobs/[id]/execute/route';
import { POST as approveRoute } from '../../src/app/api/v2/destruction-jobs/[id]/approve/route';
import { POST as createJobRoute } from '../../src/app/api/v2/destruction-jobs/route';
import { LocalDiskObjectStore } from '../../src/server/storage/localDisk';
import { setCustomObjectStore } from '../../src/server/destruction/w4/objects';

describe('W4 Z-S: 실제 파기 및 객체 삭제 무결성 테스트 (w4_z_destruction)', () => {
  let env: TestEnv;
  let client: Client;
  let tokenA: string;
  let tokenApprover: string;
  let tempStorageDir: string;
  let objectStore: LocalDiskObjectStore;
  let approverUserId: string;
  let approverMemberId: string;
  let origDelete: (key: string) => Promise<void>;

  beforeAll(async () => {
    tempStorageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cobil-w4-dest-test-'));
    process.env.OBJECT_STORE = 'local';
    process.env.OBJECT_STORE_DIR = tempStorageDir;
    objectStore = new LocalDiskObjectStore(tempStorageDir);
    setCustomObjectStore(objectStore);
    origDelete = objectStore.delete.bind(objectStore);

    env = await initTestDb('w4_z_dest');
    tokenA = await createTestToken(env.seed.userAId, { aal: 'aal2' });

    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();

    await client.query(`SELECT app.seed_retention_defaults($1)`, [env.seed.companyAId]);

    approverUserId = crypto.randomUUID();
    approverMemberId = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.member (id, company_id, auth_user_id, display_name) VALUES ($1, $2, $3, '승인자B')`,
      [approverMemberId, env.seed.companyAId, approverUserId]
    );
    await client.query(
      `INSERT INTO app.membership (id, company_id, member_id, valid_from, status) VALUES ($1, $2, $3, CURRENT_DATE, 'ACTIVE')`,
      [crypto.randomUUID(), env.seed.companyAId, approverMemberId]
    );
    await client.query(
      `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, valid_from)
       VALUES ($1, $2, $3, '*', '*', 'COMPANY', clock_timestamp() - interval '1 hour')`,
      [crypto.randomUUID(), env.seed.companyAId, approverMemberId]
    );

    tokenApprover = await createTestToken(approverUserId, { aal: 'aal2' });
  });

  afterAll(async () => {
    setCustomObjectStore(null);
    if (client) await client.end();
    if (tempStorageDir && fs.existsSync(tempStorageDir)) {
      fs.rmSync(tempStorageDir, { recursive: true, force: true });
    }
    await cleanupTestDb(env?.testDbName);
  });

  it('1. RED->GREEN: execute 후 실제 저장소 객체가 반드시 삭제되어야 하며, 객체가 남아있으면 COMPLETED/증명서 발급 실패여야 함', async () => {
    const objectKey = `companies/${env.seed.companyAId}/labor/doc-01.pdf`;
    const payload = Buffer.from('CONFIDENTIAL LABOR DATA 01');
    await objectStore.put(objectKey, payload, 'application/pdf');

    const staged = await objectStore.get(objectKey);
    expect(Buffer.from(staged).toString()).toBe('CONFIDENTIAL LABOR DATA 01');

    const fileId = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.file_object (
        id, company_id, branch_id, bucket, object_key, original_name,
        mime_type, size_bytes, status, data_class, retention_until
      ) VALUES ($1, $2, $3, 'local', $4, 'doc-01.pdf', 'application/pdf', $5, 'AVAILABLE', 'labor_record', CURRENT_DATE - 10)`,
      [fileId, env.seed.companyAId, env.seed.branchAId, objectKey, payload.length]
    );

    const createReq = makeReq({
      method: 'POST',
      url: '/api/v2/destruction-jobs',
      token: tokenA,
      companyId: env.seed.companyAId,
      body: {
        data_class: 'labor_record',
        cutoff_at: new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
      },
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    });
    const createRes = await createJobRoute(createReq);
    expect(createRes.status).toBe(201);
    const { destruction_job: createdJob } = await createRes.json();
    const jobId = createdJob.id;

    const approveReq = makeReq({
      method: 'POST',
      url: `/api/v2/destruction-jobs/${jobId}/approve`,
      token: tokenApprover,
      companyId: env.seed.companyAId,
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    });
    const approveRes = await approveRoute(approveReq, { params: Promise.resolve({ id: jobId }) });
    expect(approveRes.status).toBe(200);

    const execReq = makeReq({
      method: 'POST',
      url: `/api/v2/destruction-jobs/${jobId}/execute`,
      token: tokenApprover,
      companyId: env.seed.companyAId,
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    });
    const execRes = await executeRoute(execReq, { params: Promise.resolve({ id: jobId }) });
    expect(execRes.status).toBe(200);

    // 실제 저장소 객체 부재 확인
    await expect(objectStore.get(objectKey)).rejects.toThrow();

    // DB 상태 검증
    const fileRes = await client.query('SELECT status FROM app.file_object WHERE id = $1', [fileId]);
    expect(fileRes.rows[0].status).toBe('PURGED');
  });

  it('2. 저장소 삭제 403/500/timeout 실패 시: 미삭제 객체 DESTROYED 불가, 작업 FAILED, 증명서 0장', async () => {
    const objectKey = `companies/${env.seed.companyAId}/labor/doc-fail-403.pdf`;
    await objectStore.put(objectKey, Buffer.from('FAIL 403 DATA'), 'application/pdf');

    const fileId = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.file_object (
        id, company_id, branch_id, bucket, object_key, original_name,
        mime_type, size_bytes, status, data_class, retention_until
      ) VALUES ($1, $2, $3, 'local', $4, 'doc-fail-403.pdf', 'application/pdf', 100, 'AVAILABLE', 'labor_record', CURRENT_DATE - 10)`,
      [fileId, env.seed.companyAId, env.seed.branchAId, objectKey]
    );

    const jobId = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.destruction_job (id, company_id, branch_id, job_no, cutoff_at, status, created_by)
       VALUES ($1, $2, $3, 'DC-FAIL-1', clock_timestamp() - interval '1 day', 'APPROVED', $4)`,
      [jobId, env.seed.companyAId, env.seed.branchAId, env.seed.userAId]
    );

    await client.query(
      `INSERT INTO app.destruction_item (
        id, company_id, branch_id, destruction_job_id, resource_type,
        resource_id, data_class, retention_until, status
      ) VALUES ($1, $2, $3, $4, 'file_object', $5, 'labor_record', CURRENT_DATE - 10, 'PENDING')`,
      [crypto.randomUUID(), env.seed.companyAId, env.seed.branchAId, jobId, fileId]
    );

    // 403 오류 주입
    objectStore.delete = async (key: string) => {
      if (key.includes('fail-403')) {
        throw new Error('403 Forbidden: Storage access denied');
      }
      return origDelete(key);
    };

    const execReq = makeReq({
      method: 'POST',
      url: `/api/v2/destruction-jobs/${jobId}/execute`,
      token: tokenApprover,
      companyId: env.seed.companyAId,
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    });
    const execRes = await executeRoute(execReq, { params: Promise.resolve({ id: jobId }) });
    expect(execRes.status).toBe(200);
    const body = await execRes.json();

    // 단언: 작업 FAILED, 증명서 null
    expect(body.destruction_job.status).toBe('FAILED');
    expect(body.certificate).toBeNull();

    // DB 단언: 파일 객체는 PURGED가 아님, 증명서 0장
    const fileRes = await client.query('SELECT status FROM app.file_object WHERE id = $1', [fileId]);
    expect(fileRes.rows[0].status).not.toBe('PURGED');

    const certCount = await client.query(
      'SELECT count(*) FROM app.destruction_certificate WHERE destruction_job_id = $1',
      [jobId]
    );
    expect(Number(certCount.rows[0].count)).toBe(0);

    // 원복
    objectStore.delete = origDelete;
  });

  it('3. 다건 객체 중 두 번째 객체 실패 시: 미삭제 객체 DESTROYED 불가, 작업 FAILED, 증명서 0장', async () => {
    const key1 = `companies/${env.seed.companyAId}/labor/doc-multi-ok.pdf`;
    const key2 = `companies/${env.seed.companyAId}/labor/doc-multi-fail.pdf`;
    await objectStore.put(key1, Buffer.from('MULTI OK'), 'application/pdf');
    await objectStore.put(key2, Buffer.from('MULTI FAIL'), 'application/pdf');

    const file1Id = crypto.randomUUID();
    const file2Id = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.file_object (id, company_id, branch_id, bucket, object_key, original_name, mime_type, size_bytes, status, data_class, retention_until)
       VALUES
       ($1, $2, $3, 'local', $4, 'ok.pdf', 'application/pdf', 50, 'AVAILABLE', 'labor_record', CURRENT_DATE - 10),
       ($5, $2, $3, 'local', $6, 'fail.pdf', 'application/pdf', 50, 'AVAILABLE', 'labor_record', CURRENT_DATE - 10)`,
      [file1Id, env.seed.companyAId, env.seed.branchAId, key1, file2Id, key2]
    );

    const jobId = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.destruction_job (id, company_id, branch_id, job_no, cutoff_at, status, created_by)
       VALUES ($1, $2, $3, 'DC-FAIL-2', clock_timestamp() - interval '1 day', 'APPROVED', $4)`,
      [jobId, env.seed.companyAId, env.seed.branchAId, env.seed.userAId]
    );

    const item1Id = crypto.randomUUID();
    const item2Id = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.destruction_item (id, company_id, branch_id, destruction_job_id, resource_type, resource_id, data_class, retention_until, status)
       VALUES
       ($1, $3, $4, $5, 'file_object', $6, 'labor_record', CURRENT_DATE - 10, 'PENDING'),
       ($2, $3, $4, $5, 'file_object', $7, 'labor_record', CURRENT_DATE - 10, 'PENDING')`,
      [item1Id, item2Id, env.seed.companyAId, env.seed.branchAId, jobId, file1Id, file2Id]
    );

    // key2 삭제 시 실패 주입
    objectStore.delete = async (key: string) => {
      if (key.includes('multi-fail')) {
        throw new Error('500 Internal Error: Storage timeout');
      }
      return origDelete(key);
    };

    const execReq = makeReq({
      method: 'POST',
      url: `/api/v2/destruction-jobs/${jobId}/execute`,
      token: tokenApprover,
      companyId: env.seed.companyAId,
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    });
    const execRes = await executeRoute(execReq, { params: Promise.resolve({ id: jobId }) });
    expect(execRes.status).toBe(200);
    const body = await execRes.json();

    expect(body.destruction_job.status).toBe('FAILED');
    expect(body.certificate).toBeNull();

    // 1번 파일은 정상 PURGED, 2번 파일은 PURGED가 아님
    const f1 = await client.query('SELECT status FROM app.file_object WHERE id = $1', [file1Id]);
    const f2 = await client.query('SELECT status FROM app.file_object WHERE id = $1', [file2Id]);
    expect(f1.rows[0].status).toBe('PURGED');
    expect(f2.rows[0].status).not.toBe('PURGED');

    const certCount = await client.query(
      'SELECT count(*) FROM app.destruction_certificate WHERE destruction_job_id = $1',
      [jobId]
    );
    expect(Number(certCount.rows[0].count)).toBe(0);

    objectStore.delete = origDelete;
  });

  it('4. 완료된 작업에 대한 재실행 시 409 CONFLICT 반환', async () => {
    const jobId = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.destruction_job (id, company_id, branch_id, job_no, cutoff_at, status, created_by)
       VALUES ($1, $2, $3, 'DC-DONE-1', clock_timestamp() - interval '1 day', 'COMPLETED', $4)`,
      [jobId, env.seed.companyAId, env.seed.branchAId, env.seed.userAId]
    );

    const execReq = makeReq({
      method: 'POST',
      url: `/api/v2/destruction-jobs/${jobId}/execute`,
      token: tokenApprover,
      companyId: env.seed.companyAId,
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    });
    const execRes = await executeRoute(execReq, { params: Promise.resolve({ id: jobId }) });
    expect(execRes.status).toBe(409);
  });
});
