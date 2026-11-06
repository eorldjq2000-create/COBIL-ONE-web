import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { seedTestData, SeedData } from './fixtures/seed';
import { nextDocumentNo } from '../../src/server/db/documentNo';

describe('PGR2C Item 2: 문서번호 발급 및 sequence 격리/오버플로우 검증', () => {
  const testDbName = `cobil_pgtest_docno_${crypto.randomBytes(4).toString('hex')}`;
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

  it('컨텍스트 없이 next_document_no 호출 시 예외 발생', async () => {
    const freshClient = new Client({ ...adminConfig, database: testDbName });
    await freshClient.connect();
    try {
      await expect(
        nextDocumentNo(freshClient, 'SO', seed.taxUnitAId, '2026-05-01')
      ).rejects.toThrow(/회사 컨텍스트/);
    } finally {
      await freshClient.end();
    }
  });

  it('같은 회사·같은 해 병렬 Promise.all 20건 발급 시 1..20 연속 발급', async () => {
    const clients = await Promise.all(
      Array.from({ length: 20 }, async () => {
        const c = new Client({ ...adminConfig, database: testDbName });
        await c.connect();
        await c.query('BEGIN');
        await c.query(`SELECT app.begin_request($1, $2, $3)`, [
          seed.userAId,
          seed.companyAId,
          seed.branchAId,
        ]);
        return c;
      })
    );

    const nos = await Promise.all(
      clients.map(async (c) => {
        try {
          const no = await nextDocumentNo(c, 'MOV', seed.taxUnitAId, '2026-05-01');
          await c.query('COMMIT');
          return no;
        } finally {
          await c.end();
        }
      })
    );

    expect(nos).toHaveLength(20);
    const uniqueNos = new Set(nos);
    expect(uniqueNos.size).toBe(20);

    for (let i = 1; i <= 20; i++) {
      const expected = `MOV-2026-${String(i).padStart(8, '0')}`;
      expect(nos).toContain(expected);
    }
  });

  it('다른 사업장은 각자 1부터 시작', async () => {
    const taxUnit2Id = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO app.tax_unit (id, company_id, code, name, business_number) VALUES ($1, $2, 'TAX_2', '지점사업장', '999-88-77777')`,
      [taxUnit2Id, seed.companyAId]
    );

    await adminClient.query('BEGIN');
    try {
      await adminClient.query(
        `SELECT app.begin_request($1, $2, $3)`,
        [seed.userAId, seed.companyAId, seed.branchAId]
      );

      const docNo = await nextDocumentNo(adminClient, 'SO', taxUnit2Id, '2026-05-01');
      expect(docNo).toBe('SO-2026-00000001');
      await adminClient.query('COMMIT');
    } catch (e) {
      await adminClient.query('ROLLBACK');
      throw e;
    }
  });

  it('해가 바뀌면 1부터 시작', async () => {
    await adminClient.query('BEGIN');
    try {
      await adminClient.query(
        `SELECT app.begin_request($1, $2, $3)`,
        [seed.userAId, seed.companyAId, seed.branchAId]
      );

      const docNo = await nextDocumentNo(adminClient, 'SO', seed.taxUnitAId, '2027-01-01');
      expect(docNo).toBe('SO-2027-00000001');
      await adminClient.query('COMMIT');
    } catch (e) {
      await adminClient.query('ROLLBACK');
      throw e;
    }
  });

  it('99999999 도달 후 다음 발급 시 overflow 예외', async () => {
    await adminClient.query('BEGIN');
    try {
      await adminClient.query(
        `SELECT app.begin_request($1, $2, $3)`,
        [seed.userAId, seed.companyAId, seed.branchAId]
      );

      // 1회 발급하여 행 생성
      await nextDocumentNo(adminClient, 'SO', seed.taxUnitAId, '2026-05-01');

      // 100000000으로 강제 업데이트 (다음에 반환될 v_no가 100000000)
      await adminClient.query(
        `UPDATE app.document_sequence
         SET next_value = 100000000
         WHERE company_id = $1 AND tax_unit_id = $2 AND document_type = 'SO' AND fiscal_year = 2026`,
        [seed.companyAId, seed.taxUnitAId]
      );

      await expect(
        nextDocumentNo(adminClient, 'SO', seed.taxUnitAId, '2026-05-01')
      ).rejects.toThrow(/document number overflow/);
      await adminClient.query('ROLLBACK');
    } catch (e) {
      await adminClient.query('ROLLBACK');
      throw e;
    }
  });
});
