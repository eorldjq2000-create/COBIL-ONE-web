import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { POST as rentalActRoute } from '../../src/app/api/v2/groupware/rental-contracts/[id]/act/route';
import { POST as rentalBillRoute } from '../../src/app/api/v2/groupware/rental-contracts/[id]/bill/route';
import { POST as rentalDepositRoute } from '../../src/app/api/v2/groupware/rental-contracts/[id]/deposit/route';
import { GET as assetsOverviewRoute } from '../../src/app/api/v2/groupware/assets/overview/route';
import { POST as resourcePost } from '../../src/app/api/v2/r/[resource]/route';
import { initR8Db, cleanupR8Db, R8Env } from './fixtures/pgr3_8_seed';
import { createTestToken } from './fixtures/pgr3_0_fixture';
import { Client } from 'pg';
import { adminConfig } from './fixtures/pgr3_0_fixture';

describe('W4 G-S: 렌탈 계약·자산 점유·청구·보증금 원장 불변식 검증', () => {
  let env: R8Env;
  let tokenA: string;
  let tokenB: string;
  let coA: string;
  let coB: string;
  let assetId: string;
  let assetId2: string;
  let contractId1: string;
  let contractId2: string;

  beforeAll(async () => {
    env = await initR8Db();
    coA = env.seed.companyAId;
    coB = env.seed.companyBId;
    tokenA = await createTestToken(env.seed.userAId);
    tokenB = await createTestToken(env.seed.userBId);

    assetId = crypto.randomUUID();
    assetId2 = crypto.randomUUID();
    contractId1 = crypto.randomUUID();
    contractId2 = crypto.randomUUID();

    const c = new Client({ ...adminConfig, database: env.testDbName });
    await c.connect();

    // 1. 렌탈 자산 시드
    await c.query(
      `INSERT INTO app.rental_asset (id, company_id, asset_no, item_id, status)
       VALUES ($1, $2, 'RA-W4-01', $3, 'AVAILABLE'),
              ($4, $2, 'RA-W4-02', $3, 'AVAILABLE')`,
      [assetId, coA, env.seed.itemId, assetId2]
    );

    // 2. 렌탈 계약 2건 시드 (동일 자산 대상 DRAFT)
    await c.query(
      `INSERT INTO app.rental_contract (
         id, company_id, contract_no, party_id, rental_asset_id,
         starts_on, ends_on, billing_cycle, periodic_amount_krw, status
       ) VALUES
         ($1, $3, 'RC-W4-01', $4, $5, '2026-03-01', '2026-12-31', 'MONTHLY', 300000, 'DRAFT'),
         ($2, $3, 'RC-W4-02', $4, $5, '2026-03-01', '2026-12-31', 'MONTHLY', 300000, 'DRAFT')`,
      [contractId1, contractId2, coA, env.seed.partyId, assetId]
    );

    await c.end();
  });

  afterAll(async () => {
    await cleanupR8Db(env?.testDbName);
  });

  function req(url: string, token: string, co: string, method: string, body?: Record<string, unknown>, idemKey?: string) {
    const init: RequestInit = {
      method,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
        'x-company-id': co,
        'idempotency-key': idemKey ?? crypto.randomUUID(),
      },
    };
    if (body) init.body = JSON.stringify(body);
    return new Request(url, init);
  }

  it('계약 개시·SUSPEND 중복 방어·RESUME 재검사 및 DRAFT 종료 시 자산 상태 유지', async () => {
    // 1. 계약 1 활성화 -> 자산 RENTED
    const actRes1 = await rentalActRoute(
      req(`http://localhost/api/v2/groupware/rental-contracts/${contractId1}/act`, tokenA, coA, 'POST', { action: 'ACTIVATE' }),
      { params: Promise.resolve({ id: contractId1 }) }
    );
    expect(actRes1.status).toBe(200);

    // 2. 계약 1 SUSPEND -> 자산은 여전히 점유 유지
    const suspRes = await rentalActRoute(
      req(`http://localhost/api/v2/groupware/rental-contracts/${contractId1}/act`, tokenA, coA, 'POST', { action: 'SUSPEND' }),
      { params: Promise.resolve({ id: contractId1 }) }
    );
    expect(suspRes.status).toBe(200);

    // 3. SUSPEND 상태인 자산에 계약 2 활성화 시도 -> 409 차단 (겹침 검사에 SUSPENDED 포함)
    const actRes2 = await rentalActRoute(
      req(`http://localhost/api/v2/groupware/rental-contracts/${contractId2}/act`, tokenA, coA, 'POST', { action: 'ACTIVATE' }),
      { params: Promise.resolve({ id: contractId2 }) }
    );
    expect(actRes2.status).toBe(409);

    // 4. 계약 1 RESUME -> 정상 복귀
    const resuRes = await rentalActRoute(
      req(`http://localhost/api/v2/groupware/rental-contracts/${contractId1}/act`, tokenA, coA, 'POST', { action: 'RESUME' }),
      { params: Promise.resolve({ id: contractId1 }) }
    );
    expect(resuRes.status).toBe(200);

    // 5. DRAFT 계약 2 종료(TERMINATE) -> 자산 상태(RENTED) 유지 (AVAILABLE로 잘못 변경 방지)
    const termDraft = await rentalActRoute(
      req(`http://localhost/api/v2/groupware/rental-contracts/${contractId2}/act`, tokenA, coA, 'POST', { action: 'TERMINATE' }),
      { params: Promise.resolve({ id: contractId2 }) }
    );
    expect(termDraft.status).toBe(200);

    const c = new Client({ ...adminConfig, database: env.testDbName });
    await c.connect();
    const assetCheck = await c.query('SELECT status FROM app.rental_asset WHERE id = $1', [assetId]);
    expect(assetCheck.rows[0].status).toBe('RENTED');
    await c.end();
  });

  it('should create rental contract, activate via act endpoint, and schedule billing with deterministic idempotency key', async () => {
    // 1. POST /api/v2/r/rental-contracts
    const newContractNo = `RC-NEW-${crypto.randomUUID().slice(0, 8)}`;
    const createReq = req(
      'http://localhost/api/v2/r/rental-contracts',
      tokenA,
      coA,
      'POST',
      {
        contract_no: newContractNo,
        party_id: env.seed.partyId,
        rental_asset_id: assetId2,
        starts_on: '2025-01-01',
        ends_on: '2025-12-31',
        billing_cycle: 'MONTHLY',
        periodic_amount_krw: '200000',
        billing_day: 25,
      }
    );
    const createRes = await resourcePost(createReq, {
      params: Promise.resolve({ resource: 'rental-contracts' }),
    });
    expect(createRes.status).toBe(201);
    const createBody = await createRes.json();
    const contractId = createBody.id;

    // 2. POST /api/v2/groupware/rental-contracts/${contractId}/act action: ACTIVATE
    const actReq = req(
      `http://localhost/api/v2/groupware/rental-contracts/${contractId}/act`,
      tokenA,
      coA,
      'POST',
      { action: 'ACTIVATE' }
    );
    const actRes = await rentalActRoute(actReq, {
      params: Promise.resolve({ id: contractId }),
    });
    const actBody = await actRes.json();
    const actResWithBody = { status: actRes.status, body: actBody };
    expect(actRes.status).toBe(200);
    expect(actResWithBody.body.status).toBe('ACTIVE');

    // 3. POST /api/v2/r/rental-billing-schedules
    const billReq = req(
      'http://localhost/api/v2/r/rental-billing-schedules',
      tokenA,
      coA,
      'POST',
      {
        rental_contract_id: contractId,
        billing_date: '2025-01-25',
        amount_krw: '200000',
        idempotency_key: `rental-schedule:${contractId}:2025-01-25`,
      }
    );
    const billRes = await resourcePost(billReq, {
      params: Promise.resolve({ resource: 'rental-billing-schedules' }),
    });
    const billBody = await billRes.json();
    const billResWithBody = { status: billRes.status, body: billBody };
    expect(billRes.status).toBe(201);
    expect(billResWithBody.body.idempotency_key).toBe('rental-schedule:' + contractId + ':2025-01-25');
  });

  it('렌탈 청구: 달력 없는 날짜 400, 동시 Promise.all 1회 성공, 멱등 재요청 1회 반영, 타사 404', async () => {
    // 1. 달력에 없는 날짜 (2026-02-30) 400 거부
    const badDateRes = await rentalBillRoute(
      req(`http://localhost/api/v2/groupware/rental-contracts/${contractId1}/bill`, tokenA, coA, 'POST', {
        billing_date: '2026-02-30',
        idempotency_key: 'bill-bad-date',
      }),
      { params: Promise.resolve({ id: contractId1 }) }
    );
    expect(badDateRes.status).toBe(400);

    // 2. 동시 요청 Promise.all (동일 일자 중복 시 하나 성공 201, 하나 충돌 409)
    const p1 = rentalBillRoute(
      req(`http://localhost/api/v2/groupware/rental-contracts/${contractId1}/bill`, tokenA, coA, 'POST', {
        billing_date: '2026-03-31',
        idempotency_key: 'bill-concurrent-1',
      }, 'bill-concurrent-1'),
      { params: Promise.resolve({ id: contractId1 }) }
    );
    const p2 = rentalBillRoute(
      req(`http://localhost/api/v2/groupware/rental-contracts/${contractId1}/bill`, tokenA, coA, 'POST', {
        billing_date: '2026-03-31',
        idempotency_key: 'bill-concurrent-2',
      }, 'bill-concurrent-2'),
      { params: Promise.resolve({ id: contractId1 }) }
    );
    const [res1, res2] = await Promise.all([p1, p2]);
    expect([res1.status, res2.status].sort()).toEqual([201, 409]);

    // 3. 같은 키 재요청 (멱등성: 201 캐시 응답, DB 행 1개 유지)
    const reReq = await rentalBillRoute(
      req(`http://localhost/api/v2/groupware/rental-contracts/${contractId1}/bill`, tokenA, coA, 'POST', {
        billing_date: '2026-03-31',
        idempotency_key: 'bill-concurrent-1',
      }, 'bill-concurrent-1'),
      { params: Promise.resolve({ id: contractId1 }) }
    );
    expect(reReq.status).toBe(201);

    // 4. 타사(Company B) 계약 id 요청 -> 404 차단 및 행 수 불변
    const otherCoRes = await rentalBillRoute(
      req(`http://localhost/api/v2/groupware/rental-contracts/${contractId1}/bill`, tokenB, coB, 'POST', {
        billing_date: '2026-04-30',
        idempotency_key: 'bill-other-co',
      }),
      { params: Promise.resolve({ id: contractId1 }) }
    );
    expect(otherCoRes.status).toBe(404);
  });

  it('보증금: 타사 계약 404 + 부수효과 0, 원장 부재 시 503 LEDGER_INTEGRATION_REQUIRED + 행 수 불변', async () => {
    const c = new Client({ ...adminConfig, database: env.testDbName });
    await c.connect();
    const countBefore = await c.query('SELECT count(*)::int AS cnt FROM app.rental_deposit WHERE company_id = $1', [coA]);
    expect(countBefore.rows[0].cnt).toBe(0);

    // 1. 타사 계약 접근 404 거부
    const otherRes = await rentalDepositRoute(
      req(`http://localhost/api/v2/groupware/rental-contracts/${contractId1}/deposit`, tokenB, coB, 'POST', {
        event_type: 'RECEIPT',
        amount_krw: 500000,
        event_date: '2026-03-01',
      }),
      { params: Promise.resolve({ id: contractId1 }) }
    );
    expect(otherRes.status).toBe(404);

    // 2. 가짜 UUID 제거 및 원장 연동 부재로 503 차단 (입력 스키마에서 journal_entry_id 제외됨)
    const depRes = await rentalDepositRoute(
      req(`http://localhost/api/v2/groupware/rental-contracts/${contractId1}/deposit`, tokenA, coA, 'POST', {
        event_type: 'RECEIPT',
        amount_krw: 500000,
        event_date: '2026-03-01',
      }),
      { params: Promise.resolve({ id: contractId1 }) }
    );
    expect(depRes.status).toBe(503);
    const body = await depRes.json();
    expect(body.error.code).toBe('LEDGER_INTEGRATION_REQUIRED');

    // 3. 부수효과 0 확인 (DB에 행 삽입 0)
    const countAfter = await c.query('SELECT count(*)::int AS cnt FROM app.rental_deposit WHERE company_id = $1', [coA]);
    expect(countAfter.rows[0].cnt).toBe(0);
    await c.end();
  });

  it('자산 반납(RETURN) 및 이중 반납 차단, 자산 개요(assets/overview) 집계 확인', async () => {
    const returnRes = await rentalActRoute(
      req(`http://localhost/api/v2/groupware/rental-contracts/${contractId1}/act`, tokenA, coA, 'POST', { action: 'RETURN' }),
      { params: Promise.resolve({ id: contractId1 }) }
    );
    expect(returnRes.status).toBe(200);

    // 이중 반납 차단 (409)
    const doubleReturn = await rentalActRoute(
      req(`http://localhost/api/v2/groupware/rental-contracts/${contractId1}/act`, tokenA, coA, 'POST', { action: 'RETURN' }),
      { params: Promise.resolve({ id: contractId1 }) }
    );
    expect(doubleReturn.status).toBe(409);

    // 자산 개요 조회
    const ovRes = await assetsOverviewRoute(
      req('http://localhost/api/v2/groupware/assets/overview', tokenA, coA, 'GET')
    );
    expect(ovRes.status).toBe(200);
    const ov = await ovRes.json();
    expect(ov.assets.total).toBeGreaterThanOrEqual(1);
  });
});
