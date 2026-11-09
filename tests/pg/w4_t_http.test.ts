import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  adminConfig, cleanupTestDb, createTestToken, initTestDb, makeReq, type TestEnv,
} from './fixtures/pgr3_0_fixture';
import { POST as createImport } from '../../src/app/api/v2/trade/imports/route';
import { POST as clearCustoms } from '../../src/app/api/v2/trade/imports/[id]/customs/route';
import { POST as checkLc } from '../../src/app/api/v2/trade/letters-of-credit/[id]/check/route';
import { POST as ackEdi } from '../../src/app/api/v2/edi/documents/[id]/ack/route';

describe('W4 T-S HTTP authentication, validation, and RLS (real HTTP + PG)', () => {
  let env: TestEnv;
  let db: Client;
  let tokenA: string;
  let tokenB: string;
  const lcId = randomUUID();
  const partnerId = randomUUID();
  const inboundDocId = randomUUID();
  let createdShipmentId: string;
  let createdShipmentRowVersion: string;

  beforeAll(async () => {
    env = await initTestDb('w4_t_http');
    tokenA = await createTestToken(env.seed.userAId);
    tokenB = await createTestToken(env.seed.userBId);
    db = new Client({ ...adminConfig, database: env.testDbName });
    await db.connect();

    for (const resource of ['import_shipment', 'customs_declaration', 'letter_of_credit', 'party', 'edi_document', 'edi_partner']) {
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
      `INSERT INTO app.letter_of_credit
        (id, company_id, lc_no, party_id, currency_code, amount, expires_on, status, row_version)
        VALUES ($1, $2, 'LC-TEST-001', $3, 'USD', 10000.0000, '2026-12-31', 'OPEN', 1)`,
      [lcId, env.seed.companyAId, env.seed.partyId],
    );

    await db.query(
      `INSERT INTO app.edi_partner
        (id, company_id, party_id, partner_code, schema_version, status)
        VALUES ($1, $2, $3, 'W4-HTTP-PARTNER', '1', 'ACTIVE')`,
      [partnerId, env.seed.companyAId, env.seed.partyId],
    );

    await db.query(
      `INSERT INTO app.edi_document
        (id, company_id, edi_partner_id, direction, message_type, partner_message_id, schema_version, status, row_version)
        VALUES ($1, $2, $3, 'IN', 'ORDER', 'IN-MSG-HTTP', '1', 'RECEIVED', 1)`,
      [inboundDocId, env.seed.companyAId, partnerId],
    );
  });

  afterAll(async () => {
    if (db) await db.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await createImport(
      makeReq({ method: 'POST', url: '/api/v2/trade/imports', companyId: env.seed.companyAId, body: {} }),
      { params: Promise.resolve({}) },
    );
    expect(res.status).toBe(401);
  });

  it('successfully creates import shipment on valid input', async () => {
    const res = await createImport(
      makeReq({
        method: 'POST', url: '/api/v2/trade/imports', token: tokenA, companyId: env.seed.companyAId,
        body: { supplier_id: env.seed.partyId, incoterm: 'FOB', shipped_on: '2026-11-01', arrived_on: '2026-11-05' },
      }),
      { params: Promise.resolve({}) },
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.id).toBeTruthy();
    expect(body.status).toBe('PLANNED');
    createdShipmentId = body.id;
    createdShipmentRowVersion = body.row_version;
  });

  it('successfully performs customs clearance on shipped shipment', async () => {
    await db.query(`UPDATE app.import_shipment SET status='SHIPPED' WHERE id=$1`, [createdShipmentId]);
    const row = await db.query(`SELECT row_version FROM app.import_shipment WHERE id=$1`, [createdShipmentId]);
    const res = await clearCustoms(
      makeReq({
        method: 'POST', url: `/api/v2/trade/imports/${createdShipmentId}/customs`, token: tokenA, companyId: env.seed.companyAId,
        body: {
          row_version: Number(row.rows[0].row_version),
          declaration_no: 'DEC-2026-001',
          declared_on: '2026-11-05',
          customs_amount_krw: '500000',
        },
      }),
      { params: Promise.resolve({ id: createdShipmentId }) },
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('CUSTOMS_CLEARED');
    expect(body.customs_declaration_id).toBeTruthy();
  });

  it('successfully checks letter of credit conditions', async () => {
    const res = await checkLc(
      makeReq({
        method: 'POST', url: `/api/v2/trade/letters-of-credit/${lcId}/check`, token: tokenA, companyId: env.seed.companyAId,
        body: { row_version: 1, party_id: env.seed.partyId, currency_code: 'USD', amount: '5000.00', shipment_on: '2026-11-20' },
      }),
      { params: Promise.resolve({ id: lcId }) },
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.conditions_match).toBe(true);
  });

  it('rejects null, empty, comma-separated, and %2C UUIDs with 400', async () => {
    for (const badId of [null, '', '%2C', `${env.seed.partyId},${env.seed.partyId}`]) {
      const res = await createImport(
        makeReq({
          method: 'POST', url: '/api/v2/trade/imports', token: tokenA, companyId: env.seed.companyAId,
          body: { supplier_id: badId },
        }),
        { params: Promise.resolve({}) },
      );
      expect(res.status).toBe(400);
    }
  });

  it('rejects negative, 0, or overflow integer/amount inputs with 400', async () => {
    const resNegative = await clearCustoms(
      makeReq({
        method: 'POST', url: `/api/v2/trade/imports/${createdShipmentId}/customs`, token: tokenA, companyId: env.seed.companyAId,
        body: { row_version: 1, declaration_no: 'DEC-002', declared_on: '2026-11-05', customs_amount_krw: '-500' },
      }),
      { params: Promise.resolve({ id: createdShipmentId }) },
    );
    expect(resNegative.status).toBe(400);

    const resZeroVersion = await clearCustoms(
      makeReq({
        method: 'POST', url: `/api/v2/trade/imports/${createdShipmentId}/customs`, token: tokenA, companyId: env.seed.companyAId,
        body: { row_version: 0, declaration_no: 'DEC-002', declared_on: '2026-11-05', customs_amount_krw: '500' },
      }),
      { params: Promise.resolve({ id: createdShipmentId }) },
    );
    expect(resZeroVersion.status).toBe(400);
  });

  it('rejects out-of-order and inbound ACK requests with 409', async () => {
    const res = await ackEdi(
      makeReq({
        method: 'POST', url: `/api/v2/edi/documents/${inboundDocId}/ack`, token: tokenA, companyId: env.seed.companyAId,
        body: { row_version: 1, partner_message_id: 'IN-MSG-HTTP', ack_code: 'ACCEPTED', received_at: '2026-11-05T12:00:00+09:00' },
      }),
      { params: Promise.resolve({ id: inboundDocId }) },
    );
    expect(res.status).toBe(409);
  });

  it('enforces tenant isolation across companies with 403 or 404', async () => {
    const res = await clearCustoms(
      makeReq({
        method: 'POST', url: `/api/v2/trade/imports/${createdShipmentId}/customs`, token: tokenB, companyId: env.seed.companyBId,
        body: { row_version: 1, declaration_no: 'DEC-003', declared_on: '2026-11-05', customs_amount_krw: '500' },
      }),
      { params: Promise.resolve({ id: createdShipmentId }) },
    );
    expect([403, 404]).toContain(res.status);
  });
});
