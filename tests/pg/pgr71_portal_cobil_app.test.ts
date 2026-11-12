import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { adminConfig, cleanupTestDb, createTestToken, initTestDb, makeReq, type TestEnv } from './fixtures/pgr3_0_fixture';
import { setPool, closePool } from '../../src/server/db/pool';
import { GET as getOrders } from '../../src/app/api/v2/portal/orders/route';
import { GET as getOrderDetail } from '../../src/app/api/v2/portal/orders/[id]/route';
import { GET as getLedger } from '../../src/app/api/v2/portal/ledger/route';
import { insertPostedLines } from './fixtures/portal_posted_lines';

describe('PGR71: 포털 요청 컨텍스트 cobil_app 성립 검증', () => {
  let env: TestEnv;
  let adminClient: Client;
  let cobilClient: Client;
  let token1: string;
  let token2: string;
  let tokenX: string;
  let authU1: string;
  let authU2: string;
  let authUB: string;
  let authUX: string;
  let party1: string;
  let party2Id: string;
  let partyBId: string;
  let p1Id: string;
  let p2Id: string;
  let pbId: string;
  let pxId: string;
  let so1Id: string;
  let so2Id: string;
  let oi1Id: string;
  let oi2Id: string;

  beforeAll(async () => {
    env = await initTestDb('pgr71_ctx');
    adminClient = new Client({ ...adminConfig, database: env.testDbName });
    await adminClient.connect();

    party1 = env.seed.partyId;
    party2Id = crypto.randomUUID();
    partyBId = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO app.party (id, company_id, party_code, legal_name, normalized_name) VALUES
       ($1, $2, 'PT-71-2', '거래처71-2', '거래처71-2'),
       ($3, $4, 'PT-71-B', '거래처71-B', '거래처71-B')`,
      [party2Id, env.seed.companyAId, partyBId, env.seed.companyBId]
    );

    authU1 = crypto.randomUUID();
    authU2 = crypto.randomUUID();
    authUB = crypto.randomUUID();
    authUX = crypto.randomUUID();
    token1 = await createTestToken(authU1);
    token2 = await createTestToken(authU2);
    tokenX = await createTestToken(authUX);

    p1Id = crypto.randomUUID();
    p2Id = crypto.randomUUID();
    pbId = crypto.randomUUID();
    pxId = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO app.portal_principal (id, company_id, party_id, auth_user_id, status) VALUES
       ($1, $2, $3, $4, 'ACTIVE'),
       ($5, $6, $7, $8, 'ACTIVE'),
       ($9, $10, $11, $12, 'ACTIVE'),
       ($13, $14, $15, $16, 'SUSPENDED')`,
      [
        p1Id, env.seed.companyAId, party1, authU1,
        p2Id, env.seed.companyAId, party2Id, authU2,
        pbId, env.seed.companyBId, partyBId, authUB,
        pxId, env.seed.companyAId, party1, authUX,
      ]
    );

    so1Id = crypto.randomUUID();
    so2Id = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO app.sales_order (
        id, company_id, branch_id, document_no, party_id, order_date,
        supply_amount_krw, tax_amount_krw, total_amount_krw, status
       ) VALUES
       ($1, $2, $3, 'SO-71-1', $4, CURRENT_DATE, 10000, 1000, 11000, 'APPROVED'),
       ($5, $2, $3, 'SO-71-2', $6, CURRENT_DATE, 20000, 2000, 22000, 'APPROVED')`,
      [so1Id, env.seed.companyAId, env.seed.branchAId, party1, so2Id, party2Id]
    );

    await adminClient.query("SET session_replication_role = 'replica'");
    const [jl1, jl2] = await insertPostedLines(adminClient, env.seed.companyAId, env.seed.arAccountId, [party1, party2Id]);
    oi1Id = crypto.randomUUID();
    oi2Id = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO app.open_item (id, company_id, party_id, journal_line_id, account_id, ledger_side, original_amount_krw, status) VALUES
       ($1, $2, $3, $4, $5, 'AR', 1000, 'OPEN'),
       ($6, $2, $7, $8, $5, 'AR', 2000, 'OPEN')`,
      [oi1Id, env.seed.companyAId, party1, jl1, env.seed.arAccountId, oi2Id, party2Id, jl2]
    );
    await adminClient.query("SET session_replication_role = 'origin'");

    setPool({ host: '127.0.0.1', port: 5432, user: 'cobil_app', database: env.testDbName });
    cobilClient = new Client({ host: '127.0.0.1', port: 5432, user: 'cobil_app', database: env.testDbName });
    await cobilClient.connect();
  });

  afterAll(async () => {
    if (adminClient) await adminClient.end();
    if (cobilClient) await cobilClient.end();
    await closePool();
    await cleanupTestDb(env?.testDbName);
  });

  it('P1: authU1 토큰으로 orders, ledger 조회 시 200 및 party1 데이터 반환', async () => {
    const oRes = await getOrders(makeReq({ method: 'GET', url: '/api/v2/portal/orders', token: token1 }));
    expect(oRes.status).toBe(200);
    const oBody = await oRes.json();
    expect(oBody.rows.map((r: any) => r.id)).toEqual([so1Id]);
    expect(oBody.total).toBe(1);

    const lRes = await getLedger(makeReq({ method: 'GET', url: '/api/v2/portal/ledger', token: token1 }));
    expect(lRes.status).toBe(200);
    const lBody = await lRes.json();
    expect(lBody.rows.map((r: any) => r.id)).toEqual([oi1Id]);
  });

  it('P2: authU2 토큰으로 orders, ledger 조회 및 SO1 단건 조회 404 차단', async () => {
    const oRes = await getOrders(makeReq({ method: 'GET', url: '/api/v2/portal/orders', token: token2 }));
    expect(oRes.status).toBe(200);
    const oBody = await oRes.json();
    expect(oBody.rows.map((r: any) => r.id)).toEqual([so2Id]);

    const lRes = await getLedger(makeReq({ method: 'GET', url: '/api/v2/portal/ledger', token: token2 }));
    expect(lRes.status).toBe(200);
    const lBody = await lRes.json();
    expect(lBody.rows.map((r: any) => r.id)).toEqual([oi2Id]);

    const detailRes = await getOrderDetail(
      makeReq({ method: 'GET', url: `/api/v2/portal/orders/${so1Id}`, token: token2 }),
      { params: Promise.resolve({ id: so1Id }) }
    );
    expect(detailRes.status).toBe(404);
  });

  it('P3: authU1 토큰 + x-portal-principal-id: PB.id 헤더 위조 시 403 FORBIDDEN', async () => {
    const req = new Request('http://localhost/api/v2/portal/orders', {
      method: 'GET',
      headers: {
        authorization: `Bearer ${token1}`,
        'x-portal-principal-id': pbId,
      },
    });
    const res = await getOrders(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error.code).toBe('FORBIDDEN');
  });

  it('P4: authUX 토큰(정지된 계정)으로 조회 시 403 FORBIDDEN', async () => {
    const res = await getOrders(makeReq({ method: 'GET', url: '/api/v2/portal/orders', token: tokenX }));
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error.code).toBe('FORBIDDEN');
  });

  it('P5: cobil_app 직접 위조 GUC 설정 시 RLS 로 0건 반환', async () => {
    await cobilClient.query('BEGIN');
    await cobilClient.query(
      `SELECT set_config('app.company_id', $1, true),
              set_config('app.ctx_verified', 'true', true),
              set_config('app.request_id', gen_random_uuid()::text, true)`,
      [env.seed.companyAId]
    );
    const r1 = await cobilClient.query(`SELECT count(*)::int AS count FROM app.portal_principal`);
    const r2 = await cobilClient.query(`SELECT count(*)::int AS count FROM app.sales_order`);
    await cobilClient.query('ROLLBACK');
    expect(r1.rows[0].count).toBe(0);
    expect(r2.rows[0].count).toBe(0);
  });

  it('P6: cobil_app 직접 portal_begin_request 정지 계정 호출 시 42501 PORTAL_PRINCIPAL_INACTIVE 에러', async () => {
    let p6Err: any;
    try {
      await cobilClient.query(`SELECT app.portal_begin_request($1, null, null)`, [authUX]);
    } catch (err) {
      p6Err = err;
    }
    expect(p6Err?.code).toBe('42501');
    expect(p6Err?.message).toContain('PORTAL_PRINCIPAL_INACTIVE');
  });
});
