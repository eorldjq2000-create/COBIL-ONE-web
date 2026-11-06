import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { seedTestData, SeedData } from './fixtures/seed';
import {
  seedPlatformOperators,
  PlatformOperatorSeed,
  setupAuthEnv,
  createTestToken,
} from './fixtures/pgr2a_seed';
import { setPool, closePool } from '../../src/server/db/pool';
import { POST as createApproval } from '../../src/app/api/v2/impersonation/approvals/route';
import { POST as startSession } from '../../src/app/api/v2/impersonation/sessions/route';
import { GET as getSalesOrder } from '../../src/app/api/v2/sales-orders/[id]/route';
import { POST as createSalesOrder } from '../../src/app/api/v2/sales-orders/route';
import { GET as getJournalEntries } from '../../src/app/api/v2/journal-entries/route';

describe('PGR2A: 대리접속 권한 검증 및 차단', () => {
  const testDbName = `cobil_pgtest_pgr2a_ra_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  let seed: SeedData;
  let opSeed: PlatformOperatorSeed;
  let membershipAId: string;
  let testOrderId: string;

  beforeAll(async () => {
    await setupAuthEnv();
    setPool({ database: testDbName });

    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${testDbName}`);
    await admin.end();

    await migrate({ database: testDbName, pgConfig: adminConfig });

    const seeder = new Client({ ...adminConfig, database: testDbName });
    await seeder.connect();
    seed = await seedTestData(seeder);
    opSeed = await seedPlatformOperators(seeder);

    const memRes = await seeder.query(
      `SELECT id FROM app.membership WHERE company_id = $1 AND member_id = $2 LIMIT 1`,
      [seed.companyAId, seed.memberAId]
    );
    membershipAId = memRes.rows[0].id;

    await seeder.query(
      `INSERT INTO app.permission_grant (
        id, company_id, member_id, action, resource_type, scope_type, valid_from
       ) VALUES ($1, $2, $3, 'manage', 'impersonation_approval', 'COMPANY', clock_timestamp() - interval '1 hour')`,
      [crypto.randomUUID(), seed.companyAId, seed.memberAId]
    );

    testOrderId = crypto.randomUUID();
    await seeder.query(
      `INSERT INTO app.sales_order (
        id, company_id, branch_id, document_no, party_id, order_date,
        supply_amount_krw, tax_amount_krw, total_amount_krw, status
       ) VALUES ($1, $2, $3, 'SO-TEST-002', $4, CURRENT_DATE, 10000, 1000, 11000, 'DRAFT')`,
      [testOrderId, seed.companyAId, seed.branchAId, seed.partyId]
    );
    await seeder.end();
  });

  afterAll(async () => {
    await closePool();
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.end();
  });

  async function createActiveSession(allowed = ['sales_order']) {
    const userToken = await createTestToken(seed.userAId);
    const apprReq = new Request('http://localhost/api/v2/impersonation/approvals', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${userToken}`,
        'x-company-id': seed.companyAId,
        'content-type': 'application/json',
        'idempotency-key': `idem-appr-${crypto.randomUUID()}`,
      },
      body: JSON.stringify({ target_membership_id: membershipAId, ttl_minutes: 30 }),
    });
    const apprRes = await createApproval(apprReq);
    const appr = await apprRes.json();

    const opToken = await createTestToken(opSeed.operatorActiveAuthUserId, { aal: 'aal2' });
    const sessReq = new Request('http://localhost/api/v2/impersonation/sessions', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${opToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        company_id: seed.companyAId,
        code: appr.code,
        allowed_resources: allowed,
        minutes: 15,
      }),
    });
    const sessRes = await startSession(sessReq);
    return sessRes.json();
  }

  it('allowed_resources 밖의 자원 요청 시 403', async () => {
    const sess = await createActiveSession(['sales_order']);
    const opToken = await createTestToken(opSeed.operatorActiveAuthUserId, { aal: 'aal2' });

    const req = new Request('http://localhost/api/v2/journal-entries', {
      method: 'GET',
      headers: {
        authorization: `Bearer ${opToken}`,
        'x-company-id': seed.companyAId,
        'x-impersonation-session': sess.session_id,
      },
    });

    const res = await getJournalEntries(req);
    expect(res.status).toBe(403);
  });

  it('쓰기 메서드(POST) 시도 시 403 IMPERSONATION_READ_ONLY', async () => {
    const sess = await createActiveSession(['sales_order']);
    const opToken = await createTestToken(opSeed.operatorActiveAuthUserId, { aal: 'aal2' });

    const req = new Request('http://localhost/api/v2/sales-orders', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${opToken}`,
        'x-company-id': seed.companyAId,
        'x-impersonation-session': sess.session_id,
        'idempotency-key': 'idem-write-blocked',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        party_id: seed.partyId,
        lines: [{ item_id: seed.itemId, quantity: 1, unit_price: 1000 }],
      }),
    });

    const res = await createSalesOrder(req);
    expect(res.status).toBe(403);
    const err = await res.json();
    expect(err.error?.code).toBe('IMPERSONATION_READ_ONLY');
  });

  it('타사 x-company-id 지정 시 403 거부', async () => {
    const sess = await createActiveSession(['sales_order']);
    const opToken = await createTestToken(opSeed.operatorActiveAuthUserId, { aal: 'aal2' });

    const req = new Request(`http://localhost/api/v2/sales-orders/${testOrderId}`, {
      method: 'GET',
      headers: {
        authorization: `Bearer ${opToken}`,
        'x-company-id': seed.companyBId,
        'x-impersonation-session': sess.session_id,
      },
    });

    const res = await getSalesOrder(req, { params: Promise.resolve({ id: testOrderId }) });
    expect(res.status).toBe(403);
  });

  it('만료된 세션 또는 ENDED 세션은 403 fail-closed 거부', async () => {
    const sess = await createActiveSession(['sales_order']);
    const seeder = new Client({ ...adminConfig, database: testDbName });
    await seeder.connect();
    await seeder.query(
      `UPDATE app.impersonation_session SET status = 'ENDED' WHERE id = $1`,
      [sess.session_id]
    );
    await seeder.end();

    const opToken = await createTestToken(opSeed.operatorActiveAuthUserId, { aal: 'aal2' });
    const req = new Request(`http://localhost/api/v2/sales-orders/${testOrderId}`, {
      method: 'GET',
      headers: {
        authorization: `Bearer ${opToken}`,
        'x-company-id': seed.companyAId,
        'x-impersonation-session': sess.session_id,
      },
    });

    const res = await getSalesOrder(req, { params: Promise.resolve({ id: testOrderId }) });
    expect(res.status).toBe(403);
  });
});
