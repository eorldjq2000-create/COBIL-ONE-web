import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import * as jose from 'jose';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { setPool, closePool } from '../../src/server/db/pool';
import { seedTestData, SeedData } from './fixtures/seed';
import { POST as postSalesOrder } from '../../src/app/api/v2/sales-orders/route';
import { POST as postStockReceipt } from '../../src/app/api/v2/stock-receipts/route';
import { POST as postShipment } from '../../src/app/api/v2/shipments/route';
import { POST as confirmSalesOrder } from '../../src/app/api/v2/sales-orders/[id]/confirm/route';

describe('PGR2C Item 4 & 11: 수량×단가 상한 검증 및 v2 문서번호 패턴 단언', () => {
  const testDbName = `cobil_pgtest_limit_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  let privateKey: jose.KeyLike;
  let seed: SeedData;
  let tokenA: string;
  let adminClient: Client;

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

    adminClient = new Client({ ...adminConfig, database: testDbName });
    await adminClient.connect();
    seed = await seedTestData(adminClient);

    setPool({
      host: '127.0.0.1',
      port: 5432,
      user: 'cobil_app',
      database: testDbName,
    });

    tokenA = await new jose.SignJWT({ email: `${seed.userAId}@example.com` })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(seed.userAId)
      .setAudience('authenticated')
      .setIssuer('supabase-test')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);
  });

  afterAll(async () => {
    if (adminClient) await adminClient.end();
    await closePool();
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.end();
  });

  function makeReq(url: string, body: any, idemKey = `idem-lim-${crypto.randomUUID()}`) {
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

  it('quantity=9007199254740991, unit_price=1024 -> 400 AMOUNT_OUT_OF_RANGE + sales_order 행 0', async () => {
    const res = await postSalesOrder(
      makeReq('http://localhost/api/v2/sales-orders', {
        party_id: seed.partyId,
        lines: [
          {
            item_id: seed.itemId,
            quantity: 9007199254740991,
            unit_price: 1024,
          },
        ],
      })
    );

    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error.code).toBe('AMOUNT_OUT_OF_RANGE');

    // DB에 생성된 행이 0개인지 확인
    const countRes = await adminClient.query(
      `SELECT count(*) FROM app.sales_order WHERE company_id = $1`,
      [seed.companyAId]
    );
    expect(Number(countRes.rows[0].count)).toBe(0);
  });

  it('v2 수주·출고·입고·전표 문서번호 형식 ^(SO|SHP|MOV|RCV|JRN)-\\d{4}-\\d{8}$ 검증', async () => {
    // 1. 입고
    const rcvRes = await postStockReceipt(
      makeReq('http://localhost/api/v2/stock-receipts', {
        item_id: seed.itemId,
        to_location_id: seed.locationId,
        quantity: 10,
        unit_price: 1000,
      })
    );
    expect(rcvRes.status).toBe(201);
    const rcvData = await rcvRes.json();
    expect(rcvData.receipt.movement_no).toMatch(/^RCV-\d{4}-\d{8}$/);

    // 2. 수주
    const soRes = await postSalesOrder(
      makeReq('http://localhost/api/v2/sales-orders', {
        party_id: seed.partyId,
        lines: [
          {
            item_id: seed.itemId,
            quantity: 3,
            unit_price: 1000,
          },
        ],
      })
    );
    expect(soRes.status).toBe(201);
    const soData = await soRes.json();
    expect(soData.order.document_no).toMatch(/^SO-\d{4}-\d{8}$/);

    // 3. 확정 후 출고
    const orderId = soData.order.id;
    await confirmSalesOrder(
      makeReq(`http://localhost/api/v2/sales-orders/${orderId}/confirm`, {}),
      { params: Promise.resolve({ id: orderId }) }
    );

    const shipRes = await postShipment(
      makeReq('http://localhost/api/v2/shipments', {
        sales_order_id: orderId,
        from_location_id: seed.locationId,
      })
    );
    expect(shipRes.status).toBe(201);
    const shipData = await shipRes.json();
    expect(shipData.shipment.document_no).toMatch(/^SHP-\d{4}-\d{8}$/);
    expect(shipData.journal_entry.document_no).toMatch(/^JRN-\d{4}-\d{8}$/);

    // 출고로 발행된 stock_movement 번호도 MOV 형식인지 확인
    const movRes = await adminClient.query(
      `SELECT movement_no FROM app.stock_movement WHERE company_id = $1 AND movement_type = 'ISSUE'`,
      [seed.companyAId]
    );
    expect(movRes.rows[0].movement_no).toMatch(/^MOV-\d{4}-\d{8}$/);
  });
});
