import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  adminConfig, cleanupTestDb, createTestToken, initTestDb, makeReq, type TestEnv,
} from './fixtures/pgr3_0_fixture';
import { POST as create } from '../../src/app/api/v2/r/[resource]/route';
import { POST as transition } from '../../src/app/api/v2/r/[resource]/[id]/transition/route';

describe('W4 T-S EDI generic write isolation (real HTTP + PG)', () => {
  let env: TestEnv;
  let db: Client;
  let token: string;
  const partnerId = randomUUID();
  const documentId = randomUUID();

  beforeAll(async () => {
    env = await initTestDb('w4_t_edi');
    token = await createTestToken(env.seed.userAId);
    db = new Client({ ...adminConfig, database: env.testDbName });
    await db.connect();
    for (const resource of ['edi_partner', 'edi_document', 'edi_acknowledgement']) {
      for (const action of ['create', 'update', 'approve', 'read']) {
        await db.query(`INSERT INTO app.permission_grant
          (company_id, member_id, action, resource_type, scope_type, valid_from)
          VALUES ($1,$2,$3,$4,'COMPANY',clock_timestamp()-interval '1 hour')`,
        [env.seed.companyAId, env.seed.memberAId, action, resource]);
      }
    }
    await db.query(`INSERT INTO app.edi_partner
      (id,company_id,party_id,partner_code,schema_version)
      VALUES ($1,$2,$3,'W4-PARTNER','1')`,
    [partnerId, env.seed.companyAId, env.seed.partyId]);
    await db.query(`INSERT INTO app.edi_document
      (id,company_id,edi_partner_id,direction,message_type,partner_message_id,schema_version,status)
      VALUES ($1,$2,$3,'IN','ORDER','W4-MESSAGE','1','RECEIVED')`,
    [documentId, env.seed.companyAId, partnerId]);
  });

  afterAll(async () => {
    if (db) await db.end();
    await cleanupTestDb(env?.testDbName);
  });

  async function post(resource: string, body: unknown) {
    return create(makeReq({ method: 'POST', url: `/api/v2/r/${resource}`,
      token, companyId: env.seed.companyAId, body }),
    { params: Promise.resolve({ resource }) });
  }

  it('blocks concurrent unsigned receives for the same partner message', async () => {
    const body = { edi_partner_id: partnerId, direction: 'IN', message_type: 'ORDER',
      partner_message_id: 'UNSIGNED-CONCURRENT', schema_version: '1' };
    const responses = await Promise.all([post('edi-documents', body), post('edi-documents', body)]);
    expect(responses.map(response => response.status)).toEqual([405, 405]);
    const rows = await db.query(`SELECT count(*)::int AS n FROM app.edi_document
      WHERE company_id=$1 AND partner_message_id='UNSIGNED-CONCURRENT'`, [env.seed.companyAId]);
    expect(rows.rows[0].n).toBe(0);
  });

  it('cannot validate without checking raw rows through the generic transition', async () => {
    const response = await transition(makeReq({ method: 'POST',
      url: `/api/v2/r/edi-documents/${documentId}/transition`, token,
      companyId: env.seed.companyAId, body: { from: 'RECEIVED', to: 'VALIDATED' } }),
    { params: Promise.resolve({ resource: 'edi-documents', id: documentId }) });
    expect(response.status).toBe(405);
    const rows = await db.query('SELECT status FROM app.edi_document WHERE id=$1', [documentId]);
    expect(rows.rows[0].status).toBe('RECEIVED');
  });

  it('cannot create two acknowledgements concurrently without business confirmation', async () => {
    const responses = await Promise.all(['ACCEPTED', 'ACK'].map(ack_code =>
      post('edi-acknowledgements', { edi_document_id: documentId, ack_code,
        received_at: new Date().toISOString(), payload: {} })));
    expect(responses.map(response => response.status)).toEqual([405, 405]);
    const rows = await db.query(`SELECT count(*)::int AS n FROM app.edi_acknowledgement
      WHERE edi_document_id=$1`, [documentId]);
    expect(rows.rows[0].n).toBe(0);
  });

  it('rejects secret material nested inside partner transport JSON', async () => {
    const response = await post('edi-partners', { party_id: env.seed.partyId,
      partner_code: 'UNSAFE-W4', schema_version: '1', sftp: { password: 'unsafe-input' } });
    expect(response.status).toBe(400);
    const rows = await db.query(`SELECT count(*)::int AS n FROM app.edi_partner
      WHERE company_id=$1 AND partner_code='UNSAFE-W4'`, [env.seed.companyAId]);
    expect(rows.rows[0].n).toBe(0);
  });
});
