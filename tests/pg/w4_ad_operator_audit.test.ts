import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import { randomBytes, randomUUID } from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { seedTestData, type SeedData } from './fixtures/seed';
import { setupAuthEnv, seedPlatformOperators } from './fixtures/pgr2a_seed';
import { setPool, closePool, getPool } from '../../src/server/db/pool';
import { recordOperatorAudit, logAuditEvent, SYSTEM_ACTOR } from '../../apps/admin/src/server/operatorAudit';

describe('W4 AD-S: 0035 operator audit, context, and rate-limit functions in real PG', () => {
  const database = `cobil_pgtest_w4_audit_${randomBytes(4).toString('hex')}`;
  const config = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  const originalEnv = { ...process.env };
  let admin: Client;
  let seed: SeedData;
  let operators: Awaited<ReturnType<typeof seedPlatformOperators>>;
  let created = false;

  beforeAll(async () => {
    await setupAuthEnv();
    const cluster = new Client({ ...config, database: 'postgres' });
    await cluster.connect();
    try {
      await cluster.query(`CREATE DATABASE ${database}`);
      created = true;
    } finally {
      await cluster.end();
    }
    await migrate({ database, pgConfig: config });
    setPool({ database });
    admin = new Client({ ...config, database });
    await admin.connect();
    seed = await seedTestData(admin);
    operators = await seedPlatformOperators(admin);
  });

  afterAll(async () => {
    await admin?.end();
    await closePool();
    process.env = originalEnv;
    if (!created) return;
    const cluster = new Client({ ...config, database: 'postgres' });
    await cluster.connect();
    try {
      await cluster.query(`DROP DATABASE ${database} WITH (FORCE)`);
    } finally {
      await cluster.end();
    }
  });

  it('(a) app.record_operator_audit exists, is append-only (rejects UPDATE/DELETE), and cobil_app cannot SELECT directly', async () => {
    const reg = await admin.query("SELECT to_regprocedure('app.record_operator_audit(uuid,uuid,text,boolean)') AS proc");
    expect(reg.rows[0].proc).toBe('app.record_operator_audit(uuid,uuid,text,boolean)');

    const recordRes = await admin.query<{ recorded: boolean }>(
      'SELECT app.record_operator_audit($1::uuid, $2::uuid, $3::text, $4::boolean) AS recorded',
      [operators.operatorActiveId, seed.companyAId, 'TEST_AUDIT_ACTION', true],
    );
    expect(recordRes.rows[0]?.recorded).toBe(true);

    const rows = await admin.query('SELECT id, action FROM app.operator_audit WHERE action = $1', ['TEST_AUDIT_ACTION']);
    expect(rows.rows.length).toBe(1);
    const rowId = rows.rows[0].id;

    // UPDATE 거부 단언 (트리거로 차단)
    await expect(admin.query('UPDATE app.operator_audit SET action = $1 WHERE id = $2', ['MUTATED', rowId]))
      .rejects.toThrow(/append-only/i);

    // DELETE 거부 단언 (트리거로 차단)
    await expect(admin.query('DELETE FROM app.operator_audit WHERE id = $1', [rowId]))
      .rejects.toThrow(/append-only/i);

    // cobil_app 직접 SELECT 불가 단언
    const appClient = new Client({ ...config, database, user: 'cobil_app' });
    await appClient.connect();
    try {
      await expect(appClient.query('SELECT * FROM app.operator_audit')).rejects.toThrow(/permission denied/i);

      // 하지만 cobil_app은 함수를 통한 기록은 허용됨
      const appRecordRes = await appClient.query<{ recorded: boolean }>(
        'SELECT app.record_operator_audit($1::uuid, $2::uuid, $3::text, $4::boolean) AS recorded',
        [operators.operatorActiveId, seed.companyAId, 'COBIL_APP_ACTION', true],
      );
      expect(appRecordRes.rows[0]?.recorded).toBe(true);
    } finally {
      await appClient.end();
    }
  });

  it('(b) app.operator_company_context returns only permitted company for ACTIVE operators', async () => {
    const reg = await admin.query("SELECT to_regprocedure('app.operator_company_context(uuid,uuid)') AS proc");
    expect(reg.rows[0].proc).toBe('app.operator_company_context(uuid,uuid)');

    // ACTIVE 운영자 -> 정상 반환
    const activeRes = await admin.query<{ company: any }>(
      'SELECT app.operator_company_context($1::uuid, $2::uuid) AS company',
      [operators.operatorActiveAuthUserId, seed.companyAId],
    );
    expect(activeRes.rows[0]?.company).toMatchObject({
      id: seed.companyAId,
      name: '테스트회사A',
      status: 'ACTIVE',
    });

    // SUSPENDED 운영자 -> NULL 반환
    const suspendedRes = await admin.query<{ company: any }>(
      'SELECT app.operator_company_context($1::uuid, $2::uuid) AS company',
      [operators.operatorSuspendedAuthUserId, seed.companyAId],
    );
    expect(suspendedRes.rows[0]?.company).toBeNull();

    // 존재하지 않는 운영자 -> NULL 반환
    const unknownRes = await admin.query<{ company: any }>(
      'SELECT app.operator_company_context($1::uuid, $2::uuid) AS company',
      [randomUUID(), seed.companyAId],
    );
    expect(unknownRes.rows[0]?.company).toBeNull();

    // 존재하지 않는 회사 -> NULL 반환
    const missingCompanyRes = await admin.query<{ company: any }>(
      'SELECT app.operator_company_context($1::uuid, $2::uuid) AS company',
      [operators.operatorActiveAuthUserId, randomUUID()],
    );
    expect(missingCompanyRes.rows[0]?.company).toBeNull();
  });

  it('(c) SYSTEM_ACTOR audit record succeeds', async () => {
    // 1. 함수 직접 호출로 p_operator_id = NULL 성공 확인
    const directRes = await admin.query<{ recorded: boolean }>(
      'SELECT app.record_operator_audit(NULL, $1::uuid, $2::text, $3::boolean) AS recorded',
      [seed.companyAId, 'CRON_DIRECT_SYS', true],
    );
    expect(directRes.rows[0]?.recorded).toBe(true);

    // 2. operatorAudit.ts의 logAuditEvent(action, SYSTEM_ACTOR, details) 호출
    const logged = await logAuditEvent('CRON_EXPIRE_SUBSCRIPTIONS', SYSTEM_ACTOR, {
      companyId: seed.companyAId,
      processedCount: 5,
    });
    expect(logged).toBe(true);

    // 3. DB 확인: operator_id is NULL, action = 'CRON_EXPIRE_SUBSCRIPTIONS'
    const auditRows = await admin.query(
      'SELECT operator_id, company_id, action, succeeded FROM app.operator_audit WHERE action = $1',
      ['CRON_EXPIRE_SUBSCRIPTIONS'],
    );
    expect(auditRows.rows.length).toBe(1);
    expect(auditRows.rows[0].operator_id).toBeNull();
    expect(auditRows.rows[0].company_id).toBe(seed.companyAId);
    expect(auditRows.rows[0].succeeded).toBe(true);
  });

  it('(d) TOTP rate limit locks after 10 failures and rejects same step reuse', async () => {
    const operatorId = operators.operatorActiveId;
    const step1 = 12345678n;

    // 초기 상태 verify: OK
    const initCheck = await admin.query<{ status: string }>(
      'SELECT app.verify_totp_rate_limit($1::uuid, $2::bigint) AS status',
      [operatorId, step1],
    );
    expect(initCheck.rows[0]?.status).toBe('OK');

    // 성공 기록: OK
    const recordSuccess = await admin.query<{ status: string }>(
      'SELECT app.record_totp_result($1::uuid, $2::bigint, true) AS status',
      [operatorId, step1],
    );
    expect(recordSuccess.rows[0]?.status).toBe('OK');

    // 동일 스텝 재사용 시도: STEP_REUSED
    const reuseCheck = await admin.query<{ status: string }>(
      'SELECT app.verify_totp_rate_limit($1::uuid, $2::bigint) AS status',
      [operatorId, step1],
    );
    expect(reuseCheck.rows[0]?.status).toBe('STEP_REUSED');

    // 다음 스텝: OK
    const step2 = step1 + 1n;
    const nextCheck = await admin.query<{ status: string }>(
      'SELECT app.verify_totp_rate_limit($1::uuid, $2::bigint) AS status',
      [operatorId, step2],
    );
    expect(nextCheck.rows[0]?.status).toBe('OK');

    // 9회 실패 기록 -> FAILED
    for (let i = 0; i < 9; i++) {
      const failRes = await admin.query<{ status: string }>(
        'SELECT app.record_totp_result($1::uuid, $2::bigint, false) AS status',
        [operatorId, step2],
      );
      expect(failRes.rows[0]?.status).toBe('FAILED');
    }

    // 10번째 실패 기록 -> LOCKED
    const lockRes = await admin.query<{ status: string }>(
      'SELECT app.record_totp_result($1::uuid, $2::bigint, false) AS status',
      [operatorId, step2],
    );
    expect(lockRes.rows[0]?.status).toBe('LOCKED');

    // 잠금 상태에서 verify 시도 -> LOCKED
    const lockedCheck = await admin.query<{ status: string }>(
      'SELECT app.verify_totp_rate_limit($1::uuid, $2::bigint) AS status',
      [operatorId, step2 + 1n],
    );
    expect(lockedCheck.rows[0]?.status).toBe('LOCKED');
  });
});
