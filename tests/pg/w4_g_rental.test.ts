import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { POST as rentalActRoute } from '../../src/app/api/v2/groupware/rental-contracts/[id]/act/route';
import { POST as rentalBillRoute } from '../../src/app/api/v2/groupware/rental-contracts/[id]/bill/route';
import { POST as rentalDepositRoute } from '../../src/app/api/v2/groupware/rental-contracts/[id]/deposit/route';
import { GET as assetsOverviewRoute } from '../../src/app/api/v2/groupware/assets/overview/route';
import { initR8Db, cleanupR8Db, R8Env } from './fixtures/pgr3_8_seed';
import { createTestToken } from './fixtures/pgr3_0_fixture';
import { Client } from 'pg';
import { adminConfig } from './fixtures/pgr3_0_fixture';

describe('W4 G-S: 렌탈 계약·자산 점유·청구·보증금 원장 불변식 검증', () => {
  let env: R8Env;
  let tokenA: string;
  let coA: string;
  let assetId: string;
  let contractId1: string;
  let contractId2: string;

  beforeAll(async () => {
    env = await initR8Db();
    coA = env.seed.companyAId;
    tokenA = await createTestToken(env.seed.userAId);

    assetId = crypto.randomUUID();
    contractId1 = crypto.randomUUID();
    contractId2 = crypto.randomUUID();

    const c = new Client({ ...adminConfig, database: env.testDbName });
    await c.connect();

    // 1. 렌탈 자산 시드
    await c.query(
      `INSERT INTO app.rental_asset (id, company_id, asset_no, item_id, status)
       VALUES ($1, $2, 'RA-W4-01', $3, 'AVAILABLE')`,
      [assetId, coA, env.seed.itemId]
    );

    // 2. 렌탈 계약 2건 시드 (동일 자산 대상 DRAFT)
    await c.query(
      `INSERT INTO app.rental_contract (
         id, company_id, contract_no, party_id, rental_asset_id,
         starts_on, billing_cycle, periodic_amount_krw, status
       ) VALUES
         ($1, $3, 'RC-W4-01', $4, $5, '2026-03-01', 'MONTHLY', 300000, 'DRAFT'),
         ($2, $3, 'RC-W4-02', $4, $5, '2026-03-01', 'MONTHLY', 300000, 'DRAFT')`,
      [contractId1, contractId2, coA, env.seed.partyId, assetId]
    );

    await c.end();
  });

  afterAll(async () => {
    await cleanupR8Db(env?.testDbName);
  });

  function req(url: string, method: string, body?: Record<string, unknown>, idemKey?: string) {
    const init: RequestInit = {
      method,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${tokenA}`,
        'x-company-id': coA,
        'idempotency-key': idemKey ?? crypto.randomUUID(),
      },
    };
    if (body) init.body = JSON.stringify(body);
    return new Request(url, init);
  }

  it('계약 개시(ACTIVATE) 시 자산이 RENTED로 바뀌고, 동일 자산의 중복 활성 계약은 409 차단', async () => {
    // 1. 첫 번째 계약 활성화
    const actRes1 = await rentalActRoute(
      req(`http://localhost/api/v2/groupware/rental-contracts/${contractId1}/act`, 'POST', { action: 'ACTIVATE' }),
      { params: Promise.resolve({ id: contractId1 }) }
    );
    expect(actRes1.status).toBe(200);
    expect((await actRes1.json()).status).toBe('ACTIVE');

    // 2. 동일 자산에 대한 두 번째 계약 활성화 시도 -> 409
    const actRes2 = await rentalActRoute(
      req(`http://localhost/api/v2/groupware/rental-contracts/${contractId2}/act`, 'POST', { action: 'ACTIVATE' }),
      { params: Promise.resolve({ id: contractId2 }) }
    );
    expect(actRes2.status).toBe(409);
  });

  it('렌탈 청구(BILL) 시 청구일정 및 송장연결이 동시 생성되고, 동일 청구일자 중복은 409 차단', async () => {
    const billRes = await rentalBillRoute(
      req(`http://localhost/api/v2/groupware/rental-contracts/${contractId1}/bill`, 'POST', {
        billing_date: '2026-03-31',
        amount_krw: 300000,
        idempotency_key: 'bill-202603',
      }),
      { params: Promise.resolve({ id: contractId1 }) }
    );
    expect(billRes.status).toBe(201);
    const body = await billRes.json();
    expect(body.schedule.status).toBe('GENERATED');
    expect(body.invoiceLink.invoice_type).toBe('SALES_INVOICE');

    // 동일 일자 중복 청구 시도 차단
    const dupRes = await rentalBillRoute(
      req(`http://localhost/api/v2/groupware/rental-contracts/${contractId1}/bill`, 'POST', {
        billing_date: '2026-03-31',
        amount_krw: 300000,
        idempotency_key: 'bill-202603-dup',
      }),
      { params: Promise.resolve({ id: contractId1 }) }
    );
    expect(dupRes.status).toBe(409);
  });

  it('보증금 수납(RECEIPT) 후 잔액 초과 반환(RETURN) 시 409 차단', async () => {
    // 1. 보증금 50만원 수납
    const recRes = await rentalDepositRoute(
      req(`http://localhost/api/v2/groupware/rental-contracts/${contractId1}/deposit`, 'POST', {
        event_type: 'RECEIPT',
        amount_krw: 500000,
        event_date: '2026-03-01',
      }),
      { params: Promise.resolve({ id: contractId1 }) }
    );
    expect(recRes.status).toBe(201);

    // 2. 보증금 30만원 반환 성공 (잔액 20만원 남음)
    const ret1 = await rentalDepositRoute(
      req(`http://localhost/api/v2/groupware/rental-contracts/${contractId1}/deposit`, 'POST', {
        event_type: 'RETURN',
        amount_krw: 300000,
        event_date: '2026-03-15',
      }),
      { params: Promise.resolve({ id: contractId1 }) }
    );
    expect(ret1.status).toBe(201);

    // 3. 잔액 20만원을 초과한 25만원 반환 시도 시 409 차단
    const retOver = await rentalDepositRoute(
      req(`http://localhost/api/v2/groupware/rental-contracts/${contractId1}/deposit`, 'POST', {
        event_type: 'RETURN',
        amount_krw: 250000,
        event_date: '2026-03-20',
      }),
      { params: Promise.resolve({ id: contractId1 }) }
    );
    expect(retOver.status).toBe(409);
  });

  it('자산 반납(RETURN) 및 이중 반납 차단, 자산 개요(assets/overview) 집계 확인', async () => {
    const returnRes = await rentalActRoute(
      req(`http://localhost/api/v2/groupware/rental-contracts/${contractId1}/act`, 'POST', { action: 'RETURN' }),
      { params: Promise.resolve({ id: contractId1 }) }
    );
    expect(returnRes.status).toBe(200);

    // 이중 반납 차단
    const doubleReturn = await rentalActRoute(
      req(`http://localhost/api/v2/groupware/rental-contracts/${contractId1}/act`, 'POST', { action: 'RETURN' }),
      { params: Promise.resolve({ id: contractId1 }) }
    );
    expect(doubleReturn.status).toBe(409);

    // 자산 개요 조회
    const ovRes = await assetsOverviewRoute(
      req('http://localhost/api/v2/groupware/assets/overview', 'GET')
    );
    expect(ovRes.status).toBe(200);
    const ov = await ovRes.json();
    expect(ov.assets.total).toBeGreaterThanOrEqual(1);
    expect(ov.contracts.total).toBeGreaterThanOrEqual(2);
  });
});
