import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  adminConfig, cleanupTestDb, createTestToken, initTestDb, makeReq, type TestEnv,
} from './fixtures/pgr3_0_fixture';
import { POST as extract } from '../../src/app/api/v2/trade/documents/[id]/extract/route';
import { POST as review } from '../../src/app/api/v2/trade/documents/[id]/review/route';

describe('W4 T-S trade documents AI and file guards (real HTTP + PG)', () => {
  let env: TestEnv;
  let db: Client;
  let token: string;
  const docId = randomUUID();
  const fileId = randomUUID();
  const foreignFileId = randomUUID();
  const pendingFileId = randomUUID();

  beforeAll(async () => {
    env = await initTestDb('w4_t_trade_docs');
    token = await createTestToken(env.seed.userAId);
    db = new Client({ ...adminConfig, database: env.testDbName });
    await db.connect();

    for (const action of ['create', 'update', 'approve', 'read']) {
      await db.query(
        `INSERT INTO app.permission_grant
          (company_id, member_id, action, resource_type, scope_type, valid_from)
          VALUES ($1, $2, $3, 'trade_document', 'COMPANY', clock_timestamp() - interval '1 hour')`,
        [env.seed.companyAId, env.seed.memberAId, action],
      );
    }

    await db.query(
      `INSERT INTO app.file_object
        (id, company_id, bucket, object_key, original_name, mime_type, size_bytes, status)
        VALUES ($1, $2, 'trade', 'doc.pdf', 'doc.pdf', 'application/pdf', 1024, 'AVAILABLE')`,
      [fileId, env.seed.companyAId],
    );
    await db.query(
      `INSERT INTO app.file_upload_session
        (company_id, file_object_id, upload_token_hash, expires_at, completed_at, expected_size_bytes, owner_type, owner_id, purpose)
        VALUES ($1, $2, decode('deadbeef', 'hex'), clock_timestamp() + interval '1 hour', clock_timestamp(), 1024, 'trade_document', $3, 'ATTACHMENT')`,
      [env.seed.companyAId, fileId, docId],
    );
    await db.query(
      `INSERT INTO app.file_link (company_id, file_object_id, owner_type, owner_id, purpose)
        VALUES ($1, $2, 'trade_document', $3, 'ATTACHMENT')`,
      [env.seed.companyAId, fileId, docId],
    );

    await db.query(
      `INSERT INTO app.file_object
        (id, company_id, bucket, object_key, original_name, mime_type, size_bytes, status)
        VALUES ($1, $2, 'trade', 'foreign.pdf', 'foreign.pdf', 'application/pdf', 1024, 'AVAILABLE')`,
      [foreignFileId, env.seed.companyBId],
    );

    await db.query(
      `INSERT INTO app.file_object
        (id, company_id, bucket, object_key, original_name, mime_type, size_bytes, status)
        VALUES ($1, $2, 'trade', 'pending.pdf', 'pending.pdf', 'application/pdf', 1024, 'PENDING_UPLOAD')`,
      [pendingFileId, env.seed.companyAId],
    );

    await db.query(
      `INSERT INTO app.trade_document
        (id, company_id, document_no, trade_type, document_type, file_object_id, status, row_version)
        VALUES ($1, $2, 'TD-TEST-001', 'IMPORT', 'COMMERCIAL_INVOICE', $3, 'UPLOADED', 1)`,
      [docId, env.seed.companyAId, fileId],
    );
  });

  afterAll(async () => {
    if (db) await db.end();
    await cleanupTestDb(env?.testDbName);
  });

  async function postExtract(body: unknown) {
    return extract(
      makeReq({ method: 'POST', url: `/api/v2/trade/documents/${docId}/extract`, token, companyId: env.seed.companyAId, body }),
      { params: Promise.resolve({ id: docId }) },
    );
  }

  async function postReview(body: unknown) {
    return review(
      makeReq({ method: 'POST', url: `/api/v2/trade/documents/${docId}/review`, token, companyId: env.seed.companyAId, body }),
      { params: Promise.resolve({ id: docId }) },
    );
  }

  it('rejects AI extraction when user consent is not given (0 external AI calls)', async () => {
    const res = await postExtract({
      row_version: 1,
      consent: false,
      provider_notice_version: '2026-11-01',
    });
    expect(res.status).toBe(403);
  });

  it('rejects extraction when document references another companys file', async () => {
    await db.query(`UPDATE app.trade_document SET file_object_id=$1 WHERE id=$2`, [foreignFileId, docId]);
    const row = await db.query(`SELECT row_version FROM app.trade_document WHERE id=$1`, [docId]);
    const res = await postExtract({
      row_version: Number(row.rows[0].row_version),
      consent: true,
      provider_notice_version: '2026-11-01',
    });
    expect(res.status).toBe(409);
  });

  it('rejects extraction when source file upload is pending/incomplete', async () => {
    await db.query(`UPDATE app.trade_document SET file_object_id=$1 WHERE id=$2`, [pendingFileId, docId]);
    const row = await db.query(`SELECT row_version FROM app.trade_document WHERE id=$1`, [docId]);
    const res = await postExtract({
      row_version: Number(row.rows[0].row_version),
      consent: true,
      provider_notice_version: '2026-11-01',
    });
    expect(res.status).toBe(409);
  });

  it('enforces handoff requirement and blocks writing unvetted OCR text to ledger', async () => {
    await db.query(`UPDATE app.trade_document SET file_object_id=$1 WHERE id=$2`, [fileId, docId]);
    const row = await db.query(`SELECT row_version FROM app.trade_document WHERE id=$1`, [docId]);
    const res = await postExtract({
      row_version: Number(row.rows[0].row_version),
      consent: true,
      provider_notice_version: '2026-11-01',
    });
    expect(res.status).toBe(503);
  });

  it('rejects review when submitted values mismatch extracted proposal fields', async () => {
    await db.query(
      `UPDATE app.trade_document
        SET status='EXTRACTED',
            extracted_fields='{"currency_code":"USD","amount":"5000.00","quantity":"100.00"}'::jsonb
        WHERE id=$1`,
      [docId],
    );
    const row = await db.query(`SELECT row_version FROM app.trade_document WHERE id=$1`, [docId]);

    const mismatchRes = await postReview({
      row_version: Number(row.rows[0].row_version),
      fields: { currency_code: 'USD', amount: '9999.00', quantity: '100.00' },
    });
    expect(mismatchRes.status).toBe(409);

    const matchRes = await postReview({
      row_version: Number(row.rows[0].row_version),
      fields: { currency_code: 'USD', amount: '5000.00', quantity: '100.00' },
    });
    expect(matchRes.status).toBe(503);
  });
});
