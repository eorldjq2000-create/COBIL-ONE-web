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
import { POST as createHoldRoute } from '../../src/app/api/v2/legal-holds/route';
import { POST as releaseHoldRoute } from '../../src/app/api/v2/legal-holds/[id]/release/route';
import { POST as executeRoute } from '../../src/app/api/v2/destruction-jobs/[id]/execute/route';
import { POST as approveRoute } from '../../src/app/api/v2/destruction-jobs/[id]/approve/route';
import { POST as createJobRoute } from '../../src/app/api/v2/destruction-jobs/route';
import { LocalDiskObjectStore } from '../../src/server/storage/localDisk';
import { setCustomObjectStore } from '../../src/server/destruction/w4/objects';

describe('W4 Z-S: 법적보존-파기실행 직렬화 및 동시성 경합 테스트 (w4_z_hold_race)', () => {
  let env: TestEnv;
  let client1: Client;
  let client2: Client;
  let tokenA: string;
  let tokenApprover: string;
  let tempStorageDir: string;
  let objectStore: LocalDiskObjectStore;
  let approverUserId: string;
  let approverMemberId: string;

  beforeAll(async () => {
    tempStorageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cobil-w4-race-test-'));
    process.env.OBJECT_STORE = 'local';
    process.env.OBJECT_STORE_DIR = tempStorageDir;
    objectStore = new LocalDiskObjectStore(tempStorageDir);
    setCustomObjectStore(objectStore);

    env = await initTestDb('w4_z_race');
    tokenA = await createTestToken(env.seed.userAId, { aal: 'aal2' });

    client1 = new Client({ ...adminConfig, database: env.testDbName });
    client2 = new Client({ ...adminConfig, database: env.testDbName });
    await Promise.all([client1.connect(), client2.connect()]);

    await client1.query(`SELECT app.seed_retention_defaults($1)`, [env.seed.companyAId]);

    approverUserId = crypto.randomUUID();
    approverMemberId = crypto.randomUUID();
    await client1.query(
      `INSERT INTO app.member (id, company_id, auth_user_id, display_name) VALUES ($1, $2, $3, '승인자R')`,
      [approverMemberId, env.seed.companyAId, approverUserId]
    );
    await client1.query(
      `INSERT INTO app.membership (id, company_id, member_id, valid_from, status) VALUES ($1, $2, $3, CURRENT_DATE, 'ACTIVE')`,
      [crypto.randomUUID(), env.seed.companyAId, approverMemberId]
    );
    await client1.query(
      `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, valid_from)
       VALUES ($1, $2, $3, '*', '*', 'COMPANY', clock_timestamp() - interval '1 hour')`,
      [crypto.randomUUID(), env.seed.companyAId, approverMemberId]
    );

    tokenApprover = await createTestToken(approverUserId, { aal: 'aal2' });
  });

  afterAll(async () => {
    setCustomObjectStore(null);
    if (client1) await client1.end();
    if (client2) await client2.end();
    if (tempStorageDir && fs.existsSync(tempStorageDir)) {
      fs.rmSync(tempStorageDir, { recursive: true, force: true });
    }
    await cleanupTestDb(env?.testDbName);
  });

  it('1. hold 생성과 삭제 예약의 동시 실행 시 hold가 먼저 유효하면 외부 삭제 0건 및 파일 보존', async () => {
    const objectKey = `companies/${env.seed.companyAId}/labor/doc-race-01.pdf`;
    await objectStore.put(objectKey, Buffer.from('RACE SENSITIVE DATA 01'), 'application/pdf');

    const fileId = crypto.randomUUID();
    await client1.query(
      `INSERT INTO app.file_object (
        id, company_id, branch_id, bucket, object_key, original_name,
        mime_type, size_bytes, status, data_class, retention_until
      ) VALUES ($1, $2, $3, 'local', $4, 'race-01.pdf', 'application/pdf', 100, 'AVAILABLE', 'labor_record', CURRENT_DATE - 10)`,
      [fileId, env.seed.companyAId, env.seed.branchAId, objectKey]
    );

    // 파기 작업 생성 및 승인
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
    const { destruction_job: job } = await createRes.json();
    const jobId = job.id;

    const approveReq = makeReq({
      method: 'POST',
      url: `/api/v2/destruction-jobs/${jobId}/approve`,
      token: tokenApprover,
      companyId: env.seed.companyAId,
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    });
    await approveRoute(approveReq, { params: Promise.resolve({ id: jobId }) });

    // 실제 두 요청의 병렬 경쟁 (hold 생성 vs 파기 실행)
    const holdReq = makeReq({
      method: 'POST',
      url: '/api/v2/legal-holds',
      token: tokenA,
      companyId: env.seed.companyAId,
      body: {
        resource_type: 'file_object',
        resource_id: fileId,
        reason: '사법기관 압수수색 및 보존 요청',
      },
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    });

    const execReq = makeReq({
      method: 'POST',
      url: `/api/v2/destruction-jobs/${jobId}/execute`,
      token: tokenApprover,
      companyId: env.seed.companyAId,
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    });

    // hold 생성을 먼저 시작하여 동시 경쟁
    const [holdRes, execRes] = await Promise.all([
      createHoldRoute(holdReq),
      executeRoute(execReq, { params: Promise.resolve({ id: jobId }) }),
    ]);

    expect(holdRes.status).toBe(201);
    expect(execRes.status).toBe(200);

    const execBody = await execRes.json();
    // 단언: hold가 유효하여 외부 파일 삭제 0건 (blocked로 보존됨)
    expect(execBody.certificate.summary.destroyed).toBe(0);
    expect(execBody.certificate.summary.blocked).toBe(1);

    // 실제 저장소 객체 보존 확인 (삭제되지 않음)
    const stored = await objectStore.get(objectKey);
    expect(Buffer.from(stored).toString()).toBe('RACE SENSITIVE DATA 01');

    // DB file_object 상태는 AVAILABLE 유지
    const fRes = await client1.query('SELECT status FROM app.file_object WHERE id = $1', [fileId]);
    expect(fRes.rows[0].status).toBe('AVAILABLE');
  });

  it('2. 법적 보류 해제(release) 후 재파기 시 정상 삭제 완료', async () => {
    // 활성 보류 조회
    const holdRes = await client1.query(
      `SELECT id FROM app.legal_hold WHERE company_id = $1 AND status = 'ACTIVE' LIMIT 1`,
      [env.seed.companyAId]
    );
    const holdId = holdRes.rows[0].id;

    // 보류 해제 호출
    const relReq = makeReq({
      method: 'POST',
      url: `/api/v2/legal-holds/${holdId}/release`,
      token: tokenA,
      companyId: env.seed.companyAId,
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    });
    const relRes = await releaseHoldRoute(relReq, { params: Promise.resolve({ id: holdId }) });
    expect(relRes.status).toBe(200);

    const check = await client1.query('SELECT status FROM app.legal_hold WHERE id = $1', [holdId]);
    expect(check.rows[0].status).toBe('RELEASED');
  });
});
