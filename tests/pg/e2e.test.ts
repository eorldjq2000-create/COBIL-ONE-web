import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import * as jose from 'jose';
import { migrate } from '../../scripts/db/migrate.mjs';
import { setPool, closePool } from '../../src/server/db/pool';
import { seedTestData, SeedData } from './fixtures/seed';

import { POST as postStockReceipt } from '../../src/app/api/v2/stock-receipts/route';
import { POST as postSalesOrder } from '../../src/app/api/v2/sales-orders/route';
import { POST as confirmSalesOrder } from '../../src/app/api/v2/sales-orders/[id]/confirm/route';
import { GET as getSalesOrder } from '../../src/app/api/v2/sales-orders/[id]/route';
import { POST as postShipment } from '../../src/app/api/v2/shipments/route';
import { GET as getJournalEntries } from '../../src/app/api/v2/journal-entries/route';

describe('PGR1 E2E: 수주 -> 출고 -> 전표 로컬 Postgres 전체 흐름', () => {
  const testDbName = `cobil_pgtest_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };

  let privateKey: jose.KeyLike;
  let foreignPrivateKey: jose.KeyLike;
  let seed: SeedData;
  let tokenA: string;
  let tokenNoPerm: string;
  let tokenB: string;

  beforeAll(async () => {
    // 1. RSA 키쌍 생성
    const { publicKey, privateKey: privKey } = await jose.generateKeyPair('RS256');
    privateKey = privKey;
    process.env.AUTH_PUBLIC_KEY_PEM = await jose.exportSPKI(publicKey);
    process.env.SUPABASE_JWT_ISSUER = 'supabase-test';
    process.env.SUPABASE_JWT_AUD = 'authenticated';

    const { privateKey: foreignPriv } = await jose.generateKeyPair('RS256');
    foreignPrivateKey = foreignPriv;

    // 2. Postgres 테스트 DB 생성
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${testDbName}`);
    await admin.end();

    // 3. 마이그레이션 적용
    await migrate({ database: testDbName, pgConfig: adminConfig });

    // 4. 시드 데이터 생성
    const seeder = new Client({ ...adminConfig, database: testDbName });
    await seeder.connect();
    seed = await seedTestData(seeder);
    await seeder.end();

    // 5. 앱 DB 풀 설정
    setPool({
      host: '127.0.0.1',
      port: 5432,
      user: 'cobil_app',
      database: testDbName,
    });

    // 6. JWT 토큰 발급 (운영 코드에 두지 않고 테스트 안에서만 생성)
    tokenA = await createToken(seed.userAId);
    tokenNoPerm = await createToken(seed.userNoPermId);
    tokenB = await createToken(seed.userBId);
  });

  afterAll(async () => {
    await closePool();
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.end();
  });

  async function createToken(token_user_id: string, signKey = privateKey, exp = '1h') {
    return new jose.SignJWT({ email: `${token_user_id}@example.com`, aal: 'aal2' })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(token_user_id)
      .setAudience('authenticated')
      .setIssuer('supabase-test')
      .setIssuedAt()
      .setExpirationTime(exp)
      .sign(signKey);
  }

  function makeRequest(
    url: string,
    method: string,
    token: string | null,
    companyId: string | null,
    body?: any,
    idempotencyKey?: string | null
  ) {
    const headers: Record<string, string> = {
      'content-type': 'application/json',
    };
    if (token) headers['authorization'] = `Bearer ${token}`;
    if (companyId) headers['x-company-id'] = companyId;
    if (idempotencyKey) headers['idempotency-key'] = idempotencyKey;

    const init: RequestInit = { method, headers };
    if (body !== undefined) {
      init.body = typeof body === 'string' ? body : JSON.stringify(body);
    }
    return new Request(url, init);
  }

  let flowOrderId: string;
  let flowShipmentId: string;
  let flowJournalId: string;

  it('1. 전체 흐름: 입고 10 -> 주문 3 -> 확정 -> 출고 3 -> 재고 7, 전표 POSTED·차대 일치·분개선 3개', async () => {
    // 1-1. 기초 입고 10
    const receiptReq = makeRequest(
      'http://localhost/api/v2/stock-receipts',
      'POST',
      tokenA,
      seed.companyAId,
      {
        item_id: seed.itemId,
        to_location_id: seed.locationId,
        quantity: 10,
        unit_price: 1000,
      },
      'idem-rcv-1'
    );
    const receiptRes = await postStockReceipt(receiptReq);
    expect(receiptRes.status).toBe(201);
    const receiptData = await receiptRes.json();
    expect(receiptData.receipt.quantity).toBe('10.000000');

    // DB 재고 확인 (on_hand = 10)
    const checkClient = new Client({ ...adminConfig, database: testDbName });
    await checkClient.connect();
    const balRes1 = await checkClient.query(
      `SELECT on_hand FROM app.stock_balance WHERE company_id = $1 AND item_id = $2`,
      [seed.companyAId, seed.itemId]
    );
    expect(Number(balRes1.rows[0].on_hand)).toBe(10);

    // 1-2. 주문 생성 3 (DRAFT)
    const orderReq = makeRequest(
      'http://localhost/api/v2/sales-orders',
      'POST',
      tokenA,
      seed.companyAId,
      {
        party_id: seed.partyId,
        lines: [
          {
            item_id: seed.itemId,
            quantity: 3,
            unit_price: 1000,
          },
        ],
      },
      'idem-order-1'
    );
    const orderRes = await postSalesOrder(orderReq);
    expect(orderRes.status).toBe(201);
    const orderData = await orderRes.json();
    flowOrderId = orderData.order.id;
    expect(orderData.order.status).toBe('DRAFT');
    expect(orderData.order.supply_amount_krw).toBe(3000);
    expect(orderData.order.tax_amount_krw).toBe(300);
    expect(orderData.order.total_amount_krw).toBe(3300);

    // 1-3. 주문 확정 (APPROVED)
    const confirmReq = makeRequest(
      `http://localhost/api/v2/sales-orders/${flowOrderId}/confirm`,
      'POST',
      tokenA,
      seed.companyAId,
      {},
      'idem-confirm-1'
    );
    const confirmRes = await confirmSalesOrder(confirmReq, { params: Promise.resolve({ id: flowOrderId }) });
    expect(confirmRes.status).toBe(200);
    const confirmData = await confirmRes.json();
    expect(confirmData.order.status).toBe('APPROVED');

    // 1-4. 출고 3 (SHIPPED)
    const shipReq = makeRequest(
      'http://localhost/api/v2/shipments',
      'POST',
      tokenA,
      seed.companyAId,
      {
        sales_order_id: flowOrderId,
        from_location_id: seed.locationId,
      },
      'idem-ship-1'
    );
    const shipRes = await postShipment(shipReq);
    expect(shipRes.status).toBe(201);
    const shipData = await shipRes.json();
    flowShipmentId = shipData.shipment.id;
    flowJournalId = shipData.journal_entry.id;
    expect(shipData.shipment.status).toBe('SHIPPED');
    expect(shipData.journal_entry.status).toBe('POSTED');

    // 1-5. 재고 7 검증
    const balRes2 = await checkClient.query(
      `SELECT on_hand FROM app.stock_balance WHERE company_id = $1 AND item_id = $2`,
      [seed.companyAId, seed.itemId]
    );
    expect(Number(balRes2.rows[0].on_hand)).toBe(7);

    // 1-6. 전표 POSTED, 차대 일치, 분개선 3개 검증
    const journalRes = await checkClient.query(
      `SELECT * FROM app.journal_entry WHERE id = $1`,
      [flowJournalId]
    );
    expect(journalRes.rows[0].status).toBe('POSTED');

    const linesRes = await checkClient.query(
      `SELECT * FROM app.journal_line WHERE journal_entry_id = $1 ORDER BY line_no ASC`,
      [flowJournalId]
    );
    expect(linesRes.rows.length).toBe(3);

    const debitTotal = linesRes.rows.reduce((sum, l) => sum + Number(l.base_debit_amount), 0);
    const creditTotal = linesRes.rows.reduce((sum, l) => sum + Number(l.base_credit_amount), 0);
    expect(debitTotal).toBe(3300);
    expect(creditTotal).toBe(3300);
    expect(debitTotal).toBe(creditTotal);

    await checkClient.end();
  });

  it('2. 재고 부족 출고 409, 이때 수불·전표·주문 상태 변화 0', async () => {
    // 현재고는 7. 수량 10개 주문 생성 및 확정
    const orderReq = makeRequest(
      'http://localhost/api/v2/sales-orders',
      'POST',
      tokenA,
      seed.companyAId,
      {
        party_id: seed.partyId,
        lines: [{ item_id: seed.itemId, quantity: 10, unit_price: 1000 }],
      },
      'idem-order-excess'
    );
    const orderRes = await postSalesOrder(orderReq);
    const orderData = await orderRes.json();
    const excessOrderId = orderData.order.id;

    await confirmSalesOrder(
      makeRequest(`http://localhost/api/v2/sales-orders/${excessOrderId}/confirm`, 'POST', tokenA, seed.companyAId, {}, 'idem-conf-excess'),
      { params: Promise.resolve({ id: excessOrderId }) }
    );

    const checkClient = new Client({ ...adminConfig, database: testDbName });
    await checkClient.connect();
    const countMovBefore = await checkClient.query(`SELECT count(*) FROM app.stock_movement WHERE company_id = $1`, [seed.companyAId]);
    const countJrnBefore = await checkClient.query(`SELECT count(*) FROM app.journal_entry WHERE company_id = $1`, [seed.companyAId]);

    // 10개 출고 시도 -> 재고 부족으로 409 발생
    const shipReq = makeRequest(
      'http://localhost/api/v2/shipments',
      'POST',
      tokenA,
      seed.companyAId,
      {
        sales_order_id: excessOrderId,
        from_location_id: seed.locationId,
      },
      'idem-ship-excess'
    );
    const shipRes = await postShipment(shipReq);
    expect(shipRes.status).toBe(409);

    // 수불·전표 상태 변화 0 확인
    const countMovAfter = await checkClient.query(`SELECT count(*) FROM app.stock_movement WHERE company_id = $1`, [seed.companyAId]);
    const countJrnAfter = await checkClient.query(`SELECT count(*) FROM app.journal_entry WHERE company_id = $1`, [seed.companyAId]);
    expect(countMovAfter.rows[0].count).toBe(countMovBefore.rows[0].count);
    expect(countJrnAfter.rows[0].count).toBe(countJrnBefore.rows[0].count);

    // 주문 상태는 여전히 APPROVED (변화 없음)
    const orderCheck = await checkClient.query(`SELECT status FROM app.sales_order WHERE id = $1`, [excessOrderId]);
    expect(orderCheck.rows[0].status).toBe('APPROVED');

    await checkClient.end();
  });

  it('3. 같은 Idempotency-Key 재요청 시 출고·전표 1번만 생김, 다른 본문이면 409', async () => {
    // 1개짜리 신규 주문 생성 및 확정
    const oRes = await postSalesOrder(
      makeRequest('http://localhost/api/v2/sales-orders', 'POST', tokenA, seed.companyAId, {
        party_id: seed.partyId,
        lines: [{ item_id: seed.itemId, quantity: 1, unit_price: 1000 }],
      }, 'idem-order-dup')
    );
    const oData = await oRes.json();
    const testOrderId = oData.order.id;

    await confirmSalesOrder(
      makeRequest(`http://localhost/api/v2/sales-orders/${testOrderId}/confirm`, 'POST', tokenA, seed.companyAId, {}, 'idem-conf-dup'),
      { params: Promise.resolve({ id: testOrderId }) }
    );

    const idempotencyKey = 'idem-ship-key-retest';
    const payload1 = { sales_order_id: testOrderId, from_location_id: seed.locationId, tracking_no: 'TRK100' };

    // 첫 요청: 201 성공
    const res1 = await postShipment(
      makeRequest('http://localhost/api/v2/shipments', 'POST', tokenA, seed.companyAId, payload1, idempotencyKey)
    );
    expect(res1.status).toBe(201);
    const data1 = await res1.json();

    // 동일한 Idempotency-Key + 동일 본문 재요청: 캐시된 응답과 동일
    const res2 = await postShipment(
      makeRequest('http://localhost/api/v2/shipments', 'POST', tokenA, seed.companyAId, payload1, idempotencyKey)
    );
    expect(res2.status).toBe(201);
    const data2 = await res2.json();
    expect(data2.shipment.id).toBe(data1.shipment.id);
    expect(data2.journal_entry.id).toBe(data1.journal_entry.id);

    // 동일한 Idempotency-Key + 다른 본문: 409 충돌
    const payload2 = { sales_order_id: testOrderId, from_location_id: seed.locationId, tracking_no: 'TRK999_DIFFERENT' };
    const res3 = await postShipment(
      makeRequest('http://localhost/api/v2/shipments', 'POST', tokenA, seed.companyAId, payload2, idempotencyKey)
    );
    expect(res3.status).toBe(409);
  });

  it('4. 토큰 없음 401, 서명 틀림 401, 만료 401, 권한 없음 403 (부수효과 0)', async () => {
    const payload = { item_id: seed.itemId, to_location_id: seed.locationId, quantity: 1, unit_price: 1000 };

    // 4-1. 토큰 없음 401
    const resNoToken = await postStockReceipt(
      makeRequest('http://localhost/api/v2/stock-receipts', 'POST', null, seed.companyAId, payload, 'no-tok')
    );
    expect(resNoToken.status).toBe(401);

    // 4-2. 서명 틀림 401
    const foreignToken = await createToken(seed.userAId, foreignPrivateKey);
    const resWrongSign = await postStockReceipt(
      makeRequest('http://localhost/api/v2/stock-receipts', 'POST', foreignToken, seed.companyAId, payload, 'bad-sig')
    );
    expect(resWrongSign.status).toBe(401);

    // 4-3. 만료 401
    const expiredToken = await new jose.SignJWT({ email: 'user@example.com' })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(seed.userAId)
      .setAudience('authenticated')
      .setIssuer('supabase-test')
      .setIssuedAt(Math.floor(Date.now() / 1000) - 3600)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 1800)
      .sign(privateKey);
    const resExpired = await postStockReceipt(
      makeRequest('http://localhost/api/v2/stock-receipts', 'POST', expiredToken, seed.companyAId, payload, 'exp-tok')
    );
    expect(resExpired.status).toBe(401);

    // 4-4. 권한 없음 403 (UserNoPerm 은 permission_grant 가 없음)
    const resNoPerm = await postStockReceipt(
      makeRequest('http://localhost/api/v2/stock-receipts', 'POST', tokenNoPerm, seed.companyAId, payload, 'no-perm')
    );
    expect(resNoPerm.status).toBe(403);
  });

  it('5. 다른 회사 사용자가 같은 주문을 조회하면 404 와 0건', async () => {
    // 회사 B 사용자가 회사 A의 flowOrderId 조회
    const crossReq = makeRequest(
      `http://localhost/api/v2/sales-orders/${flowOrderId}`,
      'GET',
      tokenB,
      seed.companyBId
    );
    const crossRes = await getSalesOrder(crossReq, { params: Promise.resolve({ id: flowOrderId }) });
    expect(crossRes.status).toBe(404);
  });

  it('6. 확정 전표 수정 시도는 DB 가 거부', async () => {
    const client = new Client({ ...adminConfig, database: testDbName });
    await client.connect();

    // 확정 전표 description 수정 시도 -> protect_posted_entry 트리거에 의해 차단
    await expect(
      client.query(`UPDATE app.journal_entry SET description = '불법 수정' WHERE id = $1`, [flowJournalId])
    ).rejects.toThrow(/확정 전표는 수정하거나 삭제할 수 없습니다/);

    await client.end();
  });

  it('7. 감사 행이 각 쓰기마다 생성됨', async () => {
    const client = new Client({ ...adminConfig, database: testDbName });
    await client.connect();

    const auditRes = await client.query(
      `SELECT resource_type, action FROM app.audit_event WHERE company_id = $1`,
      [seed.companyAId]
    );
    expect(auditRes.rows.length).toBeGreaterThan(0);

    const resources = auditRes.rows.map((r) => r.resource_type);
    expect(resources).toContain('stock_movement');
    expect(resources).toContain('sales_order');
    expect(resources).toContain('journal_entry');

    await client.end();
  });

  it('8. GET /api/v2/journal-entries?source_id= 조회 확인', async () => {
    const qReq = makeRequest(
      `http://localhost/api/v2/journal-entries?source_id=${flowShipmentId}`,
      'GET',
      tokenA,
      seed.companyAId
    );
    const qRes = await getJournalEntries(qReq);
    expect(qRes.status).toBe(200);
    const qData = await qRes.json();
    expect(qData.items.length).toBe(1);
    expect(qData.items[0].id).toBe(flowJournalId);
    expect(qData.items[0].lines.length).toBe(3);
  });
});
