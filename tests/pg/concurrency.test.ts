import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import * as jose from 'jose';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { setPool, closePool } from '../../src/server/db/pool';
import { seedTestData, SeedData } from './fixtures/seed';
import { POST as postStockReceipt } from '../../src/app/api/v2/stock-receipts/route';
import { POST as postSalesOrder } from '../../src/app/api/v2/sales-orders/route';
import { POST as confirmSalesOrder } from '../../src/app/api/v2/sales-orders/[id]/confirm/route';
import { POST as postShipment } from '../../src/app/api/v2/shipments/route';

describe('Item 8: 동시 멱등 경쟁 (Parallel Promise.all) 검증', () => {
  const testDbName = `cobil_pgtest_conc_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  let privateKey: jose.KeyLike;
  let seed: SeedData;
  let tokenA: string;

  beforeAll(async () => {
    const { publicKey, privateKey: privKey } = await jose.generateKeyPair('RS256');
    privateKey = privKey;
    process.env.AUTH_PUBLIC_KEY_PEM = await jose.exportSPKI(publicKey);
    process.env.SUPABASE_JWT_ISSUER = 'supabase-test';
    process.env.SUPABASE_JWT_AUD = 'authenticated';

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

    setPool({
      host: '127.0.0.1',
      port: 5432,
      user: 'cobil_app',
      database: testDbName,
      max: 20, // 동시 요청 풀 확보
    });

    tokenA = await new jose.SignJWT({ email: `${seed.userAId}@example.com` })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(seed.userAId)
      .setAudience('authenticated')
      .setIssuer('supabase-test')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);

    // 기초 재고 100 입고
    await postStockReceipt(
      new Request('http://localhost/api/v2/stock-receipts', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${tokenA}`,
          'x-company-id': seed.companyAId,
          'idempotency-key': 'idem-seed-rcv-100',
        },
        body: JSON.stringify({
          item_id: seed.itemId,
          to_location_id: seed.locationId,
          quantity: 100,
          unit_price: 1000,
        }),
      })
    );
  });

  afterAll(async () => {
    await closePool();
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.end();
  });

  function makeReq(url: string, body: any, idemKey: string) {
    return new Request(url, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${tokenA}`,
        'x-company-id': seed.companyAId,
        'idempotency-key': idemKey,
      },
      body: JSON.stringify(body),
    });
  }

  it('병렬 Promise.all 로 같은 키·같은 본문 5개 -> 출고 1·전표 1·응답 동일', async () => {
    // 주문 1건 생성 및 확정
    const orderRes = await postSalesOrder(
      makeReq('http://localhost/api/v2/sales-orders', {
        party_id: seed.partyId,
        lines: [{ item_id: seed.itemId, quantity: 1, unit_price: 1000 }],
      }, 'idem-order-p1')
    );
    const orderId = (await orderRes.json()).order.id;

    await confirmSalesOrder(
      makeReq(`http://localhost/api/v2/sales-orders/${orderId}/confirm`, {}, 'idem-conf-p1'),
      { params: Promise.resolve({ id: orderId }) }
    );

    const sameKey = `idem-parallel-same-${Date.now()}`;
    const shipmentPayload = {
      sales_order_id: orderId,
      from_location_id: seed.locationId,
      tracking_no: 'TRK-SAME-5',
    };

    // 5개 동시 병렬 요청
    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        postShipment(makeReq('http://localhost/api/v2/shipments', shipmentPayload, sameKey))
      )
    );

    // 5개 모두 201 상태코드
    for (const res of responses) {
      expect(res.status).toBe(201);
    }

    const jsonBodies = await Promise.all(responses.map((r) => r.json()));
    const firstShipmentId = jsonBodies[0].shipment.id;
    const firstJournalId = jsonBodies[0].journal_entry.id;

    // 5개 모두 동일한 출고 및 전표 ID 반환
    for (const body of jsonBodies) {
      expect(body.shipment.id).toBe(firstShipmentId);
      expect(body.journal_entry.id).toBe(firstJournalId);
    }

    // 실제 DB 조회: 출고 행 1건, 전표 행 1건만 생성되었는지 확인
    const checkClient = new Client({ ...adminConfig, database: testDbName });
    await checkClient.connect();
    const shipRows = await checkClient.query(
      `SELECT count(*) FROM app.shipment WHERE company_id = $1 AND sales_order_id = $2`,
      [seed.companyAId, orderId]
    );
    expect(Number(shipRows.rows[0].count)).toBe(1);

    const jeRows = await checkClient.query(
      `SELECT count(*) FROM app.journal_entry WHERE company_id = $1 AND source_id = $2`,
      [seed.companyAId, firstShipmentId]
    );
    expect(Number(jeRows.rows[0].count)).toBe(1);
    await checkClient.end();
  });

  it('같은 키·다른 본문 2개 병렬 -> 부수효과 1건, 나머지 409', async () => {
    // 주문 1건 생성 및 확정
    const orderRes = await postSalesOrder(
      makeReq('http://localhost/api/v2/sales-orders', {
        party_id: seed.partyId,
        lines: [{ item_id: seed.itemId, quantity: 1, unit_price: 1000 }],
      }, 'idem-order-p2')
    );
    const orderId = (await orderRes.json()).order.id;

    await confirmSalesOrder(
      makeReq(`http://localhost/api/v2/sales-orders/${orderId}/confirm`, {}, 'idem-conf-p2'),
      { params: Promise.resolve({ id: orderId }) }
    );

    const diffKey = `idem-parallel-diff-${Date.now()}`;
    const payloadA = {
      sales_order_id: orderId,
      from_location_id: seed.locationId,
      tracking_no: 'TRK-DIFF-A',
    };
    const payloadB = {
      sales_order_id: orderId,
      from_location_id: seed.locationId,
      tracking_no: 'TRK-DIFF-B',
    };

    // 2개 동시 병렬 요청
    const [resA, resB] = await Promise.all([
      postShipment(makeReq('http://localhost/api/v2/shipments', payloadA, diffKey)),
      postShipment(makeReq('http://localhost/api/v2/shipments', payloadB, diffKey)),
    ]);

    const statuses = [resA.status, resB.status].sort();
    expect(statuses).toEqual([201, 409]);

    // DB 확인: 출고 1건만 존재
    const checkClient = new Client({ ...adminConfig, database: testDbName });
    await checkClient.connect();
    const shipRows = await checkClient.query(
      `SELECT count(*) FROM app.shipment WHERE company_id = $1 AND sales_order_id = $2`,
      [seed.companyAId, orderId]
    );
    expect(Number(shipRows.rows[0].count)).toBe(1);
    await checkClient.end();
  });
});
