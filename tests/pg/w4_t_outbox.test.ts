import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  adminConfig, cleanupTestDb, createTestToken, initTestDb, makeReq, type TestEnv,
} from './fixtures/pgr3_0_fixture';
import { requireEdiOutbox } from '../../src/server/edi/w4/outbox';
import { POST as confirm } from '../../src/app/api/v2/edi/documents/[id]/confirm/route';
import { POST as send } from '../../src/app/api/v2/edi/documents/[id]/send/route';

describe('W4 T-S EDI outbox and confirmation boundaries (real HTTP + PG)', () => {
  let env: TestEnv;
  let db: Client;
  let token: string;
  const partnerId = randomUUID();
  const inboundDocId = randomUUID();
  const outboundDocId = randomUUID();
  const draftDocId = randomUUID();

  beforeAll(async () => {
    env = await initTestDb('w4_t_outbox');
    token = await createTestToken(env.seed.userAId);
    db = new Client({ ...adminConfig, database: env.testDbName });
    await db.connect();

    for (const resource of ['edi_partner', 'edi_document']) {
      for (const action of ['create', 'update', 'approve', 'read']) {
        await db.query(
          `INSERT INTO app.permission_grant
            (company_id, member_id, action, resource_type, scope_type, valid_from)
            VALUES ($1, $2, $3, $4, 'COMPANY', clock_timestamp() - interval '1 hour')`,
          [env.seed.companyAId, env.seed.memberAId, action, resource],
        );
      }
    }

    await db.query(
      `INSERT INTO app.edi_partner
        (id, company_id, party_id, partner_code, schema_version, status)
        VALUES ($1, $2, $3, 'W4-OUTBOX-PARTNER', '1', 'ACTIVE')`,
      [partnerId, env.seed.companyAId, env.seed.partyId],
    );

    await db.query(
      `INSERT INTO app.edi_document
        (id, company_id, edi_partner_id, direction, message_type, partner_message_id, schema_version, status, row_version)
        VALUES ($1, $2, $3, 'IN', 'ORDER', 'IN-MSG-001', '1', 'VALIDATED', 1)`,
      [inboundDocId, env.seed.companyAId, partnerId],
    );

    await db.query(
      `INSERT INTO app.edi_document
        (id, company_id, edi_partner_id, direction, message_type, partner_message_id, schema_version, status, row_version)
        VALUES ($1, $2, $3, 'OUT', 'DESADV', 'OUT-MSG-001', '1', 'VALIDATED', 1)`,
      [outboundDocId, env.seed.companyAId, partnerId],
    );

    await db.query(
      `INSERT INTO app.edi_document
        (id, company_id, edi_partner_id, direction, message_type, partner_message_id, schema_version, status, row_version)
        VALUES ($1, $2, $3, 'IN', 'ORDER', 'DRAFT-MSG-001', '1', 'RECEIVED', 1)`,
      [draftDocId, env.seed.companyAId, partnerId],
    );
  });

  afterAll(async () => {
    if (db) await db.end();
    await cleanupTestDb(env?.testDbName);
  });

  async function postConfirm(id: string, body: unknown) {
    return confirm(
      makeReq({ method: 'POST', url: `/api/v2/edi/documents/${id}/confirm`, token, companyId: env.seed.companyAId, body }),
      { params: Promise.resolve({ id }) },
    );
  }

  async function postSend(id: string, body: unknown) {
    return send(
      makeReq({ method: 'POST', url: `/api/v2/edi/documents/${id}/send`, token, companyId: env.seed.companyAId, body }),
      { params: Promise.resolve({ id }) },
    );
  }

  it('requireEdiOutbox helper throws 503 EDI_OUTBOX_HANDOFF_REQUIRED', () => {
    expect(() => requireEdiOutbox()).toThrowError(/준비 중입니다/);
  });

  it('rejects confirm on document in unvalidated state', async () => {
    const res = await postConfirm(draftDocId, { row_version: 1 });
    expect(res.status).toBe(409);
  });

  it('rejects confirm when attempting to confirm outbound document', async () => {
    const res = await postConfirm(outboundDocId, { row_version: 1 });
    expect(res.status).toBe(409);
  });

  it('enforces X outbox handoff contract on validated inbound document confirmation', async () => {
    const res = await postConfirm(inboundDocId, { row_version: 1 });
    expect(res.status).toBe(503);
  });

  it('rejects send on unvalidated or inbound document', async () => {
    const resInbound = await postSend(inboundDocId, { row_version: 1 });
    expect(resInbound.status).toBe(409);

    const resDraft = await postSend(draftDocId, { row_version: 1 });
    expect(resDraft.status).toBe(409);
  });

  it('enforces X outbox lease handoff contract on validated outbound document send', async () => {
    const res = await postSend(outboundDocId, { row_version: 1 });
    expect(res.status).toBe(503);
  });
});
