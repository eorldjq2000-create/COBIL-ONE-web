import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { seedTestData, SeedData } from './fixtures/seed';

describe('PGR2B Migration: 0004_import_engine.sql permissions & references', () => {
  const testDbName = `cobil_pgtest_imp4ref_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };

  let seed: SeedData;
  let adminClient: Client;
  let appClient: Client;

  beforeAll(async () => {
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${testDbName}`);
    await admin.end();

    await migrate({ database: testDbName, pgConfig: adminConfig });

    const seeder = new Client({ ...adminConfig, database: testDbName });
    await seeder.connect();
    seed = await seedTestData(seeder);
    await seeder.end();

    adminClient = new Client({ ...adminConfig, database: testDbName });
    await adminClient.connect();

    appClient = new Client({
      host: '127.0.0.1',
      port: 5432,
      user: 'cobil_app',
      database: testDbName,
    });
    await appClient.connect();
  });

  afterAll(async () => {
    if (adminClient) await adminClient.end();
    if (appClient) await appClient.end();
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.end();
  });

  it('checks cobil_app permissions: delete forbidden on import_row, allowed on import_mapping', async () => {
    await expect(
      appClient.query(`DELETE FROM app.import_row WHERE company_id = $1`, [seed.companyAId])
    ).rejects.toThrow(/permission denied/i);

    const res = await appClient.query(
      `DELETE FROM app.import_mapping WHERE company_id = $1`,
      [seed.companyAId]
    );
    expect(res.rowCount).toBeDefined();
  });

  it('counts references with app.count_references', async () => {
    const partyId = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO app.party (id, company_id, party_code, legal_name, normalized_name, status)
       VALUES ($1, $2, 'REF-01', 'Ref Party', 'refparty', 'ACTIVE')`,
      [partyId, seed.companyAId]
    );

    const countRes1 = await adminClient.query(
      `SELECT app.count_references('app.party'::regclass, $1, $2) as count`,
      [seed.companyAId, partyId]
    );
    expect(Number(countRes1.rows[0].count)).toBe(0);

    const soId = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO app.sales_order (id, company_id, document_no, party_id, order_date, status)
       VALUES ($1, $2, 'SO-REF-01', $3, CURRENT_DATE, 'DRAFT')`,
      [soId, seed.companyAId, partyId]
    );

    const countRes2 = await adminClient.query(
      `SELECT app.count_references('app.party'::regclass, $1, $2) as count`,
      [seed.companyAId, partyId]
    );
    expect(Number(countRes2.rows[0].count)).toBe(1);
  });
});
