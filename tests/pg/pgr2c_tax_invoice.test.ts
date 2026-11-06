import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { seedTestData, SeedData } from './fixtures/seed';

describe('PGR2C Item 5: 세금계산서 CANCELLED 최종화 및 불변성 가드 검증', () => {
  const testDbName = `cobil_pgtest_taxinv_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  let seed: SeedData;
  let adminClient: Client;
  let invoiceId: string;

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

    // ISSUED 세금계산서 1건 등록
    invoiceId = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO app.tax_invoice (
        id, company_id, branch_id, tax_unit_id, document_no,
        supplier_party_id, customer_party_id,
        counterparty_biz_reg_no, counterparty_company_name, counterparty_representative_name,
        legal_snapshot, issue_date, supply_amount_krw, tax_amount_krw, status
      ) VALUES ($1, $2, $3, $4, 'TXI-2026-00000001', $5, $5, '123-45-67890', '상호A', '대표자A', '{"snap":1}'::jsonb, CURRENT_DATE, 100000, 10000, 'ISSUED')`,
      [invoiceId, seed.companyAId, seed.branchAId, seed.taxUnitAId, seed.partyId]
    );
  });

  afterAll(async () => {
    if (adminClient) await adminClient.end();
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.end();
  });

  it('ISSUED 에서 status CANCELLED 와 금액 변경을 동시에 시도하면 거부', async () => {
    await expect(
      adminClient.query(
        `UPDATE app.tax_invoice
         SET status = 'CANCELLED', supply_amount_krw = 200000
         WHERE id = $1`,
        [invoiceId]
      )
    ).rejects.toThrow(/금액·당사자·스냅샷은 수정할 수 없습니다/);
  });

  it('ISSUED -> CANCELLED (금액 등 그대로) 전환 성공', async () => {
    const res = await adminClient.query(
      `UPDATE app.tax_invoice
       SET status = 'CANCELLED'
       WHERE id = $1
       RETURNING status`,
      [invoiceId]
    );
    expect(res.rows[0].status).toBe('CANCELLED');
  });

  it('CANCELLED 상태에서 status DRAFT 로 복귀 시도 시 거부', async () => {
    await expect(
      adminClient.query(
        `UPDATE app.tax_invoice
         SET status = 'DRAFT'
         WHERE id = $1`,
        [invoiceId]
      )
    ).rejects.toThrow(/취소\(CANCELLED\)된 세금계산서는 수정할 수 없습니다/);
  });

  it('CANCELLED 상태에서 금액 수정 시도 시 거부', async () => {
    await expect(
      adminClient.query(
        `UPDATE app.tax_invoice
         SET supply_amount_krw = 999999
         WHERE id = $1`,
        [invoiceId]
      )
    ).rejects.toThrow(/취소\(CANCELLED\)된 세금계산서는 수정할 수 없습니다/);
  });

  it('CANCELLED 상태에서 취소 사유/컬럼 수정 시도 시에도 거부', async () => {
    await expect(
      adminClient.query(
        `UPDATE app.tax_invoice
         SET modification_reason = '변심'
         WHERE id = $1`,
        [invoiceId]
      )
    ).rejects.toThrow(/취소\(CANCELLED\)된 세금계산서는 수정할 수 없습니다/);
  });
});
