import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { adminConfig, cleanupTestDb, createTestToken, initTestDb, makeReq, type TestEnv } from './fixtures/pgr3_0_fixture';
import { setPool } from '../../src/server/db/pool';
import { GET as getSummary } from '../../src/app/api/v2/portal/summary/route';
import { GET as getDeliveryNote } from '../../src/app/api/v2/portal/shipments/[id]/delivery-note/route';
import { insertPostedLines } from './fixtures/portal_posted_lines';

describe('W4 U-S: 포털 v2 요약 및 거래명세서 검증 (w4_u_summary_delivery)', () => {
  let env: TestEnv;
  let client: Client;
  let tokenA: string;
  let otherPartyId: string;
  let testShipmentId: string;
  let otherShipmentId: string;

  beforeAll(async () => {
    env = await initTestDb('w4_u_sum_del');
    setPool({ database: env.testDbName, user: 'postgres' });
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();

    const authUserId = crypto.randomUUID();
    tokenA = await createTestToken(authUserId);

    await client.query(
      `INSERT INTO app.portal_principal (id, company_id, party_id, auth_user_id, status)
       VALUES ($1, $2, $3, $4, 'ACTIVE')`,
      [crypto.randomUUID(), env.seed.companyAId, env.seed.partyId, authUserId]
    );

    otherPartyId = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.party (id, company_id, party_code, legal_name, normalized_name)
       VALUES ($1, $2, 'PT-OTHER', '다른거래처', '다른거래처')`,
      [otherPartyId, env.seed.companyAId]
    );

    // (a) 주문 생성: partyA APPROVED, PARTIALLY_FULFILLED, FULFILLED, DRAFT + otherParty APPROVED
    const oApproved = crypto.randomUUID();
    const oPartial = crypto.randomUUID();
    const oFulfilled = crypto.randomUUID();
    const oDraft = crypto.randomUUID();
    const oOther = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.sales_order (id, company_id, document_no, party_id, order_date, status) VALUES
       ($1, $2, 'SO-APP', $3, CURRENT_DATE, 'APPROVED'),
       ($4, $2, 'SO-PAR', $3, CURRENT_DATE, 'PARTIALLY_FULFILLED'),
       ($5, $2, 'SO-FUL', $3, CURRENT_DATE, 'FULFILLED'),
       ($6, $2, 'SO-DRA', $3, CURRENT_DATE, 'DRAFT'),
       ($7, $2, 'SO-OTH', $8, CURRENT_DATE, 'APPROVED')`,
      [oApproved, env.seed.companyAId, env.seed.partyId, oPartial, oFulfilled, oDraft, oOther, otherPartyId]
    );

    // (b) 출하 생성: 이번달 SHIPPED 1건, 이번달 CANCELLED 1건, 지난달(40일전) SHIPPED 1건, 다른거래처 이번달 1건
    testShipmentId = crypto.randomUUID();
    const sCancelled = crypto.randomUUID();
    const sPastMonth = crypto.randomUUID();
    otherShipmentId = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.shipment (id, company_id, document_no, sales_order_id, status, shipped_at, tracking_no) VALUES
       ($1, $2, 'SHIP-NOTE-001', $3, 'SHIPPED', clock_timestamp(), 'TRK-01'),
       ($4, $2, 'SH-02', $3, 'CANCELLED', clock_timestamp(), 'TRK-02'),
       ($5, $2, 'SH-03', $3, 'SHIPPED', clock_timestamp() - interval '40 days', 'TRK-03'),
       ($6, $2, 'SH-04', $7, 'SHIPPED', clock_timestamp(), 'TRK-04')`,
      [testShipmentId, env.seed.companyAId, oApproved, sCancelled, sPastMonth, otherShipmentId, oOther]
    );

    // (c) open_item: OPEN 100000, PARTIALLY_SETTLED 50000(alloc 20000), SETTLED 70000, 다른거래처 OPEN 999
    await client.query("SET session_replication_role = 'replica'");
    const oiOpen = crypto.randomUUID();
    const oiPartial = crypto.randomUUID();
    const oiSettled = crypto.randomUUID();
    const oiOther = crypto.randomUUID();
    const [jlOpen, jlPartial, jlSettled, jlOther] = await insertPostedLines(client, env.seed.companyAId, env.seed.arAccountId, [env.seed.partyId, env.seed.partyId, env.seed.partyId, otherPartyId]);
    await client.query(
      `INSERT INTO app.open_item (id, company_id, party_id, journal_line_id, account_id, ledger_side, original_amount_krw, status) VALUES
       ($1, $2, $3, $4, $9, 'AR', 100000, 'OPEN'),
       ($5, $2, $3, $10, $9, 'AR', 50000, 'PARTIALLY_SETTLED'),
       ($6, $2, $3, $11, $9, 'AR', 70000, 'SETTLED'),
       ($7, $2, $8, $12, $9, 'AR', 999, 'OPEN')`,
      [oiOpen, env.seed.companyAId, env.seed.partyId, jlOpen, oiPartial, oiSettled, oiOther, otherPartyId, env.seed.arAccountId, jlPartial, jlSettled, jlOther]
    );
    await client.query(
      `INSERT INTO app.open_item_allocation (id, company_id, debit_open_item_id, credit_open_item_id, amount_krw, allocated_on, idempotency_key)
       VALUES ($1, $2, $3, $4, 20000, CURRENT_DATE, $5)`,
      [crypto.randomUUID(), env.seed.companyAId, oiPartial, oiSettled, `alloc-${crypto.randomUUID()}`]
    );
    await client.query("SET session_replication_role = 'origin'");

    // (d) 명세서용 주문·출하 라인 생성 (수량 3·단가 1000.5, 수량 2·단가 500)
    const sol1Id = crypto.randomUUID();
    const sol2Id = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.sales_order_line (id, company_id, sales_order_id, line_no, item_id, quantity, unit_price) VALUES
       ($1, $2, $3, 1, $4, 10, 1000.5),
       ($5, $2, $3, 2, $4, 10, 500)`,
      [sol1Id, env.seed.companyAId, oApproved, env.seed.itemId, sol2Id]
    );

    await client.query(
      `INSERT INTO app.shipment_line (id, company_id, shipment_id, sales_order_line_id, item_id, quantity, created_at) VALUES
       ($1, $2, $3, $4, $5, 3, clock_timestamp() - interval '10 seconds'),
       ($6, $2, $3, $7, $5, 2, clock_timestamp() - interval '5 seconds')`,
      [crypto.randomUUID(), env.seed.companyAId, testShipmentId, sol1Id, env.seed.itemId, crypto.randomUUID(), sol2Id]
    );
  });

  afterAll(async () => {
    if (client) await client.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('요약: in_progress_orders, shipments_this_month, receivable_balance 집계 검증', async () => {
    const res = await getSummary(makeReq({ method: 'GET', url: '/api/v2/portal/summary', token: tokenA }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.in_progress_orders).toBe(2);
    expect(body.shipments_this_month).toBe(1);
    expect(body.receivable_balance).toBe(130000);
  });

  it('명세서: 정상 조회 및 라인별 계산·합계·당사/거래처 상호 검증', async () => {
    const res = await getDeliveryNote(
      makeReq({ method: 'GET', url: `/api/v2/portal/shipments/${testShipmentId}/delivery-note`, token: tokenA }),
      { params: Promise.resolve({ id: testShipmentId }) }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.items).toHaveLength(2);
    expect(body.items[0]).toMatchObject({ item_name: '스마트 부품', qty: 3, unit_price: 1000.5, amount: 3002 });
    expect(body.items[1]).toMatchObject({ item_name: '스마트 부품', qty: 2, unit_price: 500, amount: 1000 });
    expect(body.total_amount).toBe(4002);
    expect(body.seller.company_name).toBe('테스트회사A');
    expect(body.client.client_name).toBe('코빌상사');
  });

  it('명세서: 다른 거래처 출하 또는 미존재 출하는 404를 반환해야 한다', async () => {
    const otherRes = await getDeliveryNote(
      makeReq({ method: 'GET', url: `/api/v2/portal/shipments/${otherShipmentId}/delivery-note`, token: tokenA }),
      { params: Promise.resolve({ id: otherShipmentId }) }
    );
    expect(otherRes.status).toBe(404);

    const nonRes = await getDeliveryNote(
      makeReq({ method: 'GET', url: `/api/v2/portal/shipments/${crypto.randomUUID()}/delivery-note`, token: tokenA }),
      { params: Promise.resolve({ id: crypto.randomUUID() }) }
    );
    expect(nonRes.status).toBe(404);
  });

  it('인증 거부: 세션 토큰 없이 요약 호출 시 401을 반환해야 한다', async () => {
    const res = await getSummary(makeReq({ method: 'GET', url: '/api/v2/portal/summary' }));
    expect(res.status).toBe(401);
  });
});
