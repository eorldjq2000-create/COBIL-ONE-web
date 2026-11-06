import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import * as jose from 'jose';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { setPool, closePool } from '../../src/server/db/pool';
import { seedTestData, SeedData } from './fixtures/seed';
import { calculateTaxAmount } from '../../src/server/finance/tax';
import { POST as postSalesOrder } from '../../src/app/api/v2/sales-orders/route';

describe('Item 9: 금액 정밀도 및 BigInt 계산 검증', () => {
  const testDbName = `cobil_pgtest_prec_${crypto.randomBytes(4).toString('hex')}`;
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

  function makeOrderReq(body: any, idemKey = `idem-prec-${Date.now()}`) {
    return new Request('http://localhost/api/v2/sales-orders', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${tokenA}`,
        'x-company-id': seed.companyAId,
        'idempotency-key': idemKey,
      },
      body: JSON.stringify(body),
    });
  }

  it('calculateTaxAmount: BigInt 정밀 계산 및 부가세 반올림/올림/내림 일치', async () => {
    // 1. 대용량 BigInt 공급가액 부가세 (내림)
    const bigSupply = BigInt(9007199254740991) * BigInt(2); // 18014398509481982n
    const taxBig = await calculateTaxAmount(adminClient as any, seed.companyAId, bigSupply);
    expect(taxBig).toBe(BigInt('1801439850948198'));

    // 2. 회사 설정 ROUND 적용 후 반올림 검증
    await adminClient.query(
      `INSERT INTO app.company_setting (id, company_id, setting_key, value, effective_from)
       VALUES ($1, $2, 'vat_rounding', '"ROUND"', clock_timestamp())`,
      [crypto.randomUUID(), seed.companyAId]
    );

    const taxRound15 = await calculateTaxAmount(adminClient as any, seed.companyAId, BigInt(15));
    expect(taxRound15).toBe(BigInt(2));

    const taxRound14 = await calculateTaxAmount(adminClient as any, seed.companyAId, BigInt(14));
    expect(taxRound14).toBe(BigInt(1));
  });

  it('sales-orders API: quantity=9007199254740991, unit_price=2 초과/대용량 주문 정상 처리', async () => {
    const res = await postSalesOrder(
      makeOrderReq({
        party_id: seed.partyId,
        lines: [
          {
            item_id: seed.itemId,
            quantity: 9007199254740991,
            unit_price: 2,
          },
        ],
      }, 'idem-bigint-order-1')
    );

    expect(res.status).toBe(201);
    const data = await res.json();
    expect(String(data.order.supply_amount_krw)).toBe('18014398509481982');

    // DB bigint 문자열 저장 확인
    const dbOrder = await adminClient.query(
      `SELECT supply_amount_krw, tax_amount_krw, total_amount_krw FROM app.sales_order WHERE id = $1`,
      [data.order.id]
    );
    expect(dbOrder.rows[0].supply_amount_krw).toBe('18014398509481982');
  });

  it('sales-orders API: 안전정수 상한 초과 또는 비정수/음수 입력 400 거부', async () => {
    // 1. MAX_SAFE_INTEGER 초과 수량
    const resOver = await postSalesOrder(
      makeOrderReq({
        party_id: seed.partyId,
        lines: [{ item_id: seed.itemId, quantity: 9007199254740992, unit_price: 100 }],
      }, 'idem-over-safe')
    );
    expect(resOver.status).toBe(400);

    // 2. 음수 단가
    const resNeg = await postSalesOrder(
      makeOrderReq({
        party_id: seed.partyId,
        lines: [{ item_id: seed.itemId, quantity: 10, unit_price: -1 }],
      }, 'idem-neg-price')
    );
    expect(resNeg.status).toBe(400);

    // 3. 소수점 수량 (정수만 허용)
    const resFloat = await postSalesOrder(
      makeOrderReq({
        party_id: seed.partyId,
        lines: [{ item_id: seed.itemId, quantity: 1.5, unit_price: 100 }],
      }, 'idem-float-qty')
    );
    expect(resFloat.status).toBe(400);
  });
});
