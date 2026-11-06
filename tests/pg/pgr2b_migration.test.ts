import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { seedTestData, SeedData } from './fixtures/seed';

describe('PGR2B Migration: 0004_import_engine.sql lifecycle guards', () => {
  const testDbName = `cobil_pgtest_imp4_${crypto.randomBytes(4).toString('hex')}`;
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

    const seeder = new Client({ ...adminConfig, database: testDbName });
    await seeder.connect();
    seed = await seedTestData(seeder);
    await seeder.end();

    adminClient = new Client({ ...adminConfig, database: testDbName });
    await adminClient.connect();
  });

  afterAll(async () => {
    if (adminClient) await adminClient.end();
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.end();
  });

  it('allows null source_key for multiple rows, but enforces uniqueness when not null', async () => {
    const jobId = crypto.randomUUID();
    const fileId = crypto.randomUUID();

    await adminClient.query(
      `INSERT INTO app.file_object (id, company_id, bucket, object_key, original_name, mime_type, size_bytes)
       VALUES ($1, $2, 'pending-r2', 'obj-test', 'file.csv', 'text/csv', 100)`,
      [fileId, seed.companyAId]
    );

    await adminClient.query(
      `INSERT INTO app.import_job (id, company_id, source_system, target_type, file_object_id, idempotency_key, status)
       VALUES ($1, $2, 'ECOUNT', 'party', $3, 'idemp-1', 'UPLOADED')`,
      [jobId, seed.companyAId, fileId]
    );

    const r1 = crypto.randomUUID();
    const r2 = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO app.import_row (id, company_id, import_job_id, row_no, source_key, raw_data, status)
       VALUES ($1, $2, $3, 1, null, '{"a":"1"}', 'PENDING')`,
      [r1, seed.companyAId, jobId]
    );
    await adminClient.query(
      `INSERT INTO app.import_row (id, company_id, import_job_id, row_no, source_key, raw_data, status)
       VALUES ($1, $2, $3, 2, null, '{"a":"2"}', 'PENDING')`,
      [r2, seed.companyAId, jobId]
    );

    await adminClient.query(
      `UPDATE app.import_row SET source_key = 'KEY-1', status = 'VALID' WHERE id = $1`,
      [r1]
    );
    await expect(
      adminClient.query(
        `UPDATE app.import_row SET source_key = 'KEY-1', status = 'VALID' WHERE id = $1`,
        [r2]
      )
    ).rejects.toThrow();
  });

  it('enforces import_job lifecycle state transitions', async () => {
    const jobId = crypto.randomUUID();
    const fileId = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO app.file_object (id, company_id, bucket, object_key, original_name, mime_type, size_bytes)
       VALUES ($1, $2, 'pending-r2', 'obj-lifecycle', 'file.csv', 'text/csv', 100)`,
      [fileId, seed.companyAId]
    );
    await adminClient.query(
      `INSERT INTO app.import_job (id, company_id, source_system, target_type, file_object_id, idempotency_key, status)
       VALUES ($1, $2, 'ECOUNT', 'party', $3, 'idemp-lifecycle', 'UPLOADED')`,
      [jobId, seed.companyAId, fileId]
    );

    await expect(
      adminClient.query(`UPDATE app.import_job SET status = 'COMPLETED' WHERE id = $1`, [jobId])
    ).rejects.toThrow();

    await adminClient.query(`UPDATE app.import_job SET status = 'MAPPED' WHERE id = $1`, [jobId]);
    await adminClient.query(`UPDATE app.import_job SET status = 'VALIDATING' WHERE id = $1`, [jobId]);
    await adminClient.query(`UPDATE app.import_job SET status = 'PREVIEW_READY' WHERE id = $1`, [jobId]);
  });

  it('enforces import_row lifecycle and prevents modifying IMPORTED target_id/normalized_data', async () => {
    const jobId = crypto.randomUUID();
    const fileId = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO app.file_object (id, company_id, bucket, object_key, original_name, mime_type, size_bytes)
       VALUES ($1, $2, 'pending-r2', 'obj-row', 'file.csv', 'text/csv', 100)`,
      [fileId, seed.companyAId]
    );
    await adminClient.query(
      `INSERT INTO app.import_job (id, company_id, source_system, target_type, file_object_id, idempotency_key, status)
       VALUES ($1, $2, 'ECOUNT', 'party', $3, 'idemp-row', 'UPLOADED')`,
      [jobId, seed.companyAId, fileId]
    );

    const rowId = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO app.import_row (id, company_id, import_job_id, row_no, source_key, raw_data, status)
       VALUES ($1, $2, $3, 1, 'P-01', '{"name":"A"}', 'PENDING')`,
      [rowId, seed.companyAId, jobId]
    );

    await expect(
      adminClient.query(`UPDATE app.import_row SET status = 'IMPORTED' WHERE id = $1`, [rowId])
    ).rejects.toThrow();

    await adminClient.query(`UPDATE app.import_row SET status = 'VALID' WHERE id = $1`, [rowId]);
    const targetPartyId = crypto.randomUUID();
    await adminClient.query(
      `UPDATE app.import_row SET status = 'IMPORTED', target_id = $1, normalized_data = '{"name":"A"}' WHERE id = $2`,
      [targetPartyId, rowId]
    );

    await expect(
      adminClient.query(
        `UPDATE app.import_row SET target_id = $1 WHERE id = $2`,
        [crypto.randomUUID(), rowId]
      )
    ).rejects.toThrow();
  });
});
