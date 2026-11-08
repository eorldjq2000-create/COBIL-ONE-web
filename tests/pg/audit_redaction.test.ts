import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { seedTestData, SeedData } from './fixtures/seed';

describe('tests/pg/audit_redaction.test.ts — 감사 로그 민감정보(주민번호/HMAC/계좌) 마스킹 검증', () => {
  const testDbName = `cobil_pgtest_audit_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  let seed: SeedData;
  let seeder: Client;

  beforeAll(async () => {
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${testDbName}`);
    await admin.end();

    await migrate({ database: testDbName, pgConfig: adminConfig });

    seeder = new Client({ ...adminConfig, database: testDbName });
    await seeder.connect();
    seed = await seedTestData(seeder);
  });

  afterAll(async () => {
    if (seeder) await seeder.end().catch(() => {});
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.end();
  });

  it('employee 테이블에 주민번호 암호문 및 HMAC 포함 행을 삽입/수정 시 audit_event 에서 마스킹 처리됨', async () => {
    const employeeId = crypto.randomUUID();
    const rawCipher = Buffer.from('encrypted_resident_id_secret_bytes_12345');
    const rawHmac = Buffer.from('hmac_hash_digest_bytes_67890');

    // 1. INSERT 실행
    await seeder.query(
      `INSERT INTO app.employee (
        id, company_id, employee_no, name, resident_id_ciphertext, resident_id_hmac, resident_id_masked, hired_on, status
      ) VALUES ($1, $2, 'EMP_SEC_01', '홍길동', $3, $4, '900101-1******', CURRENT_DATE, 'ACTIVE')`,
      [employeeId, seed.companyAId, rawCipher, rawHmac]
    );

    // INSERT 감사 이벤트 확인
    const insertAuditRes = await seeder.query(
      `SELECT diff_summary FROM app.audit_event
       WHERE company_id = $1 AND resource_type = 'employee' AND resource_id = $2
       ORDER BY occurred_at ASC`,
      [seed.companyAId, employeeId]
    );

    expect(insertAuditRes.rows.length).toBeGreaterThanOrEqual(1);
    const insertSummary = insertAuditRes.rows[0].diff_summary;
    expect(insertSummary.op).toBe('INSERT');
    expect(insertSummary.after.resident_id_ciphertext).toBe('[REDACTED]');
    expect(insertSummary.after.resident_id_hmac).toBe('[REDACTED]');

    // 2. UPDATE 실행
    await seeder.query(
      `UPDATE app.employee SET name = '홍길동_수정' WHERE id = $1`,
      [employeeId]
    );

    // UPDATE 감사 이벤트 확인
    const updateAuditRes = await seeder.query(
      `SELECT diff_summary FROM app.audit_event
       WHERE company_id = $1 AND resource_type = 'employee' AND resource_id = $2
       ORDER BY occurred_at DESC LIMIT 1`,
      [seed.companyAId, employeeId]
    );

    const updateSummary = updateAuditRes.rows[0].diff_summary;
    expect(updateSummary.op).toBe('UPDATE');
    expect(updateSummary.before.resident_id_ciphertext).toBe('[REDACTED]');
    expect(updateSummary.before.resident_id_hmac).toBe('[REDACTED]');
    expect(updateSummary.after.resident_id_ciphertext).toBe('[REDACTED]');
    expect(updateSummary.after.resident_id_hmac).toBe('[REDACTED]');
  });

  it('payroll_result 테이블에 계좌 암호문 포함 행 삽입 시 audit_event 에서 마스킹 처리됨', async () => {
    const payrollRunId = crypto.randomUUID();
    const resultId = crypto.randomUUID();
    const rawBankCipher = Buffer.from('encrypted_bank_account_secret_123');

    await seeder.query(
      `INSERT INTO app.payroll_run (id, company_id, document_no, period_start, period_end, formula_version, input_snapshot, status)
       VALUES ($1, $2, 'PR_SEC_01', '2026-11-01', '2026-11-30', 'v1', '{}'::jsonb, 'CALCULATED')`,
      [payrollRunId, seed.companyAId]
    );

    const empId = crypto.randomUUID();
    await seeder.query(
      `INSERT INTO app.employee (id, company_id, employee_no, name, hired_on)
       VALUES ($1, $2, 'EMP_PAY_01', '김급여', CURRENT_DATE)`,
      [empId, seed.companyAId]
    );

    await seeder.query(
      `INSERT INTO app.payroll_result (
        id, company_id, payroll_run_id, employee_id, attribution_month,
        gross_amount_krw, deduction_amount_krw, net_amount_krw,
        encrypted_bank_account, calculation_snapshot
      ) VALUES ($1, $2, $3, $4, '2026-11-01', 3000000, 300000, 2700000, $5, '{}'::jsonb)`,
      [resultId, seed.companyAId, payrollRunId, empId, rawBankCipher]
    );

    const auditRes = await seeder.query(
      `SELECT diff_summary FROM app.audit_event
       WHERE company_id = $1 AND resource_type = 'payroll_result' AND resource_id = $2`,
      [seed.companyAId, resultId]
    );

    expect(auditRes.rows.length).toBe(1);
    const summary = auditRes.rows[0].diff_summary;
    expect(summary.after.encrypted_bank_account).toBe('[REDACTED]');
  });
});
