import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { seedTestData, SeedData } from './fixtures/seed';

describe('PGR2C Item 7: 보존 정책 시드(seed_retention_defaults) 검증', () => {
  const testDbName = `cobil_pgtest_retseed_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  let seed: SeedData;
  let adminClient: Client;

  beforeAll(async () => {
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${testDbName}`);
    await admin.end();

    await migrate({ database: testDbName, pgConfig: adminConfig });

    adminClient = new Client({ ...adminConfig, database: testDbName });
    await adminClient.connect();
    seed = await seedTestData(adminClient);
  });

  afterAll(async () => {
    if (adminClient) await adminClient.end();
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.end();
  });

  it('null company_id 전달 시 예외 발생', async () => {
    await expect(
      adminClient.query(`SELECT app.seed_retention_defaults(null)`)
    ).rejects.toThrow(/company_id/);
  });

  it('정상 시드 호출 시 5개 기본 보존 정책 생성 및 설정값 검증', async () => {
    await adminClient.query(`SELECT app.seed_retention_defaults($1)`, [seed.companyAId]);

    const res = await adminClient.query(
      `SELECT data_class, retention_months, trigger_event, legal_basis, requires_expert_confirmation
       FROM app.retention_policy
       WHERE company_id = $1
       ORDER BY data_class ASC`,
      [seed.companyAId]
    );

    expect(res.rows).toHaveLength(5);
    const byClass = Object.fromEntries(res.rows.map((r) => [r.data_class, r]));

    // 1. journal_voucher: 60개월, requires_expert_confirmation = true
    expect(byClass.journal_voucher.retention_months).toBe(60);
    expect(byClass.journal_voucher.trigger_event).toBe('filing_deadline');
    expect(byClass.journal_voucher.legal_basis).toBe('국세기본법 §85의3');
    expect(byClass.journal_voucher.requires_expert_confirmation).toBe(true);

    // 2. commercial_ledger: 120개월, requires_expert_confirmation = false
    expect(byClass.commercial_ledger.retention_months).toBe(120);
    expect(byClass.commercial_ledger.trigger_event).toBe('ledger_closed');
    expect(byClass.commercial_ledger.legal_basis).toBe('상법 §33');
    expect(byClass.commercial_ledger.requires_expert_confirmation).toBe(false);

    // 3. labor_record: 36개월, requires_expert_confirmation = false
    expect(byClass.labor_record.retention_months).toBe(36);
    expect(byClass.labor_record.trigger_event).toBe('employment_ended');
    expect(byClass.labor_record.legal_basis).toBe('근로기준법 §42');
    expect(byClass.labor_record.requires_expert_confirmation).toBe(false);

    // 4. access_log: 24개월, requires_expert_confirmation = false
    expect(byClass.access_log.retention_months).toBe(24);
    expect(byClass.access_log.trigger_event).toBe('logged_at');
    expect(byClass.access_log.legal_basis).toBe('개인정보 안전성 확보조치 기준 §8');
    expect(byClass.access_log.requires_expert_confirmation).toBe(false);

    // 5. payroll_record: retention_months = null, requires_expert_confirmation = true
    expect(byClass.payroll_record.retention_months).toBeNull();
    expect(byClass.payroll_record.trigger_event).toBe('wage_ledger_closed');
    expect(byClass.payroll_record.legal_basis).toBe('근로기준법 §42');
    expect(byClass.payroll_record.requires_expert_confirmation).toBe(true);
  });

  it('중복 시드 호출 시 멱등성 유지 (기존 행 유지, 에러 없음)', async () => {
    await adminClient.query(`SELECT app.seed_retention_defaults($1)`, [seed.companyAId]);

    const countRes = await adminClient.query(
      `SELECT count(*) FROM app.retention_policy WHERE company_id = $1`,
      [seed.companyAId]
    );
    expect(Number(countRes.rows[0].count)).toBe(5);
  });
});
