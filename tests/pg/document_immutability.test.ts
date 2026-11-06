import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { seedTestData, SeedData } from './fixtures/seed';

describe('Item 5: 확정 문서(세금계산서·급여) 상태 강등 방어 및 불변성 검증', () => {
  const testDbName = `cobil_pgtest_doc_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  let seed: SeedData;
  let adminClient: Client;
  let taxInvoiceId: string;
  let payrollRunId: string;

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

    // 1. ISSUED 세금계산서 생성
    taxInvoiceId = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO app.tax_invoice (
        id, company_id, tax_unit_id, document_no, supplier_party_id, customer_party_id,
        counterparty_biz_reg_no, counterparty_company_name, counterparty_representative_name,
        legal_snapshot, issue_date, supply_amount_krw, tax_amount_krw, status
      ) VALUES (
        $1, $2, $3, 'TI-TEST-001', $4, $4,
        '123-45-67890', '상대거래처', '김대표',
        '{"verified": true}'::jsonb, CURRENT_DATE, 100000, 10000, 'ISSUED'
      )`,
      [taxInvoiceId, seed.companyAId, seed.taxUnitAId, seed.partyId]
    );

    // 2. 급여 런 및 결과 생성: DRAFT 생성 -> 결과 추가 -> FINALIZED 확정
    payrollRunId = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO app.payroll_run (
        id, company_id, document_no, period_start, period_end, formula_version, input_snapshot, status
      ) VALUES ($1, $2, 'PR-TEST-001', '2026-11-01', '2026-11-30', 'v1', '{}'::jsonb, 'DRAFT')`,
      [payrollRunId, seed.companyAId]
    );

    const employeeId = crypto.randomUUID();
    const resultId = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO app.payroll_result (
        id, company_id, payroll_run_id, employee_id, attribution_month,
        gross_amount_krw, net_amount_krw, deduction_amount_krw, calculation_snapshot, encrypted_bank_account
      ) VALUES (
        $1, $2, $3, $4, '2026-11-01',
        3000000, 2700000, 300000, '{}'::jsonb, $5
      )`,
      [resultId, seed.companyAId, payrollRunId, employeeId, Buffer.from('ENC_ACCOUNT_CIPHER_TEXT')]
    );

    await adminClient.query(
      `UPDATE app.payroll_run SET status = 'FINALIZED' WHERE id = $1`,
      [payrollRunId]
    );
  });

  afterAll(async () => {
    if (adminClient) await adminClient.end();
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.end();
  });

  it('ISSUED 세금계산서는 DRAFT로 상태 강등 거부', async () => {
    await expect(
      adminClient.query(`UPDATE app.tax_invoice SET status = 'DRAFT' WHERE id = $1`, [taxInvoiceId])
    ).rejects.toThrow();
  });

  it('ISSUED 세금계산서는 DELETE 거부', async () => {
    await expect(
      adminClient.query(`DELETE FROM app.tax_invoice WHERE id = $1`, [taxInvoiceId])
    ).rejects.toThrow(/삭제할 수 없습니다/);
  });

  it('FINALIZED 급여 런은 DRAFT로 상태 강등 거부', async () => {
    await expect(
      adminClient.query(`UPDATE app.payroll_run SET status = 'DRAFT' WHERE id = $1`, [payrollRunId])
    ).rejects.toThrow();
  });

  it('FINALIZED 급여 런은 PAID로 정상 전이 성공 (계좌 암호문 존재)', async () => {
    const res = await adminClient.query(
      `UPDATE app.payroll_run SET status = 'PAID' WHERE id = $1 RETURNING status`,
      [payrollRunId]
    );
    expect(res.rows[0].status).toBe('PAID');
  });

  it('PAID 완료된 급여 런은 다른 상태로 변경 거부', async () => {
    await expect(
      adminClient.query(`UPDATE app.payroll_run SET status = 'FINALIZED' WHERE id = $1`, [payrollRunId])
    ).rejects.toThrow(/지급\(PAID\) 완료된 급여 런의 상태는 변경할 수 없습니다/);
  });
});
