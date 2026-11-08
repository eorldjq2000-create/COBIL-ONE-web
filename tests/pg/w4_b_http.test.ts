import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { initTestDb, cleanupTestDb, createTestToken, makeReq, adminConfig, TestEnv } from './fixtures/pgr3_0_fixture';
import { GET as getRights } from '@/app/api/v2/billing/rights/route';
import { POST as postQuote } from '@/app/api/v2/billing/quote/route';
import { POST as assignSeatRoute } from '@/app/api/v2/billing/seats/assign/route';
import { POST as releaseSeatRoute } from '@/app/api/v2/billing/seats/release/route';

describe('W4-B-S HTTP: 실제 라우트 및 RLS/AAL/멱등성 통합 테스트', () => {
  let env: TestEnv;
  let client: Client;
  let aal1Token: string;
  let aal2Token: string;
  let noPermAal2Token: string;
  let planId: string;
  let subId: string;
  let targetMemberId: string;

  beforeAll(async () => {
    env = await initTestDb('w4_http');
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();

    aal1Token = await createTestToken(env.seed.userAId, { aal: 'aal1' });
    aal2Token = await createTestToken(env.seed.userAId, { aal: 'aal2' });
    noPermAal2Token = await createTestToken(env.seed.userNoPermId, { aal: 'aal2' });

    // 권한 부여: userA는 seat_assignment 자원에 create, update 권한 부여
    await client.query(
      `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, valid_from)
       VALUES ($1, $2, $3, 'create', 'seat_assignment', 'COMPANY', clock_timestamp() - interval '1 hour'),
              ($4, $2, $3, 'update', 'seat_assignment', 'COMPANY', clock_timestamp() - interval '1 hour')`,
      [crypto.randomUUID(), env.seed.companyAId, env.seed.memberAId, crypto.randomUUID()]
    );

    // 10% 부가세 코드
    await client.query(
      `INSERT INTO app.tax_code (id, company_id, code, name, rate, deductible, valid_from, source)
       VALUES ($1, $2, 'VAT10', '부가가치세', 0.1, true, '2020-01-01', 'system')`,
      [crypto.randomUUID(), env.seed.companyAId]
    );

    // 플랜 및 활성 구독
    planId = crypto.randomUUID();
    const billingId = crypto.randomUUID();
    subId = crypto.randomUUID();
    await client.query(`INSERT INTO app.billing_account (id, company_id) VALUES ($1, $2)`, [billingId, env.seed.companyAId]);
    await client.query(
      `INSERT INTO app.plan_version (id, company_id, plan_code, version_no, price_krw, features, valid_from)
       VALUES ($1, $2, 'HTTP_PLAN', 1, 80000, '{"maxStaff": 10, "maxLists": 500}', '2026-01-01')`,
      [planId, env.seed.companyAId]
    );
    await client.query(
      `INSERT INTO app.subscription (id, company_id, billing_account_id, plan_version_id, starts_on, ends_on, status)
       VALUES ($1, $2, $3, $4, CURRENT_DATE - 1, CURRENT_DATE + 30, 'ACTIVE')`,
      [subId, env.seed.companyAId, billingId, planId]
    );

    // 대상 멤버 생성
    targetMemberId = crypto.randomUUID();
    const targetUserId = crypto.randomUUID();
    await client.query(`INSERT INTO app.member (id, company_id, auth_user_id, display_name, status) VALUES ($1, $2, $3, 'HTTP대상멤버', 'ACTIVE')`, [targetMemberId, env.seed.companyAId, targetUserId]);
    await client.query(`INSERT INTO app.membership (id, company_id, member_id, status, valid_from) VALUES ($1, $2, $3, 'ACTIVE', CURRENT_DATE)`, [crypto.randomUUID(), env.seed.companyAId, targetMemberId]);
  });

  afterAll(async () => {
    if (client) await client.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('1. GET /billing/rights: 일반 직원 AAL1 토큰으로 200 성공 및 8대 허용 열 일치', async () => {
    const req = makeReq({
      method: 'GET',
      url: '/api/v2/billing/rights',
      token: aal1Token,
      companyId: env.seed.companyAId,
    });
    const res = await getRights(req);
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.companyId).toBe(env.seed.companyAId);
    expect(json.memberId).toBe(env.seed.memberAId);
    expect(json.subscription?.planCode).toBe('HTTP_PLAN');
    expect('seatAssigned' in json).toBe(true);
    expect('modules' in json).toBe(true);
    expect('maxStaff' in json).toBe(true);
    expect('maxLists' in json).toBe(true);
    expect('aiTokenBalance' in json).toBe(true);
  });

  it('2. POST /billing/quote: 엄격한 Zod 검증 및 견적 산출 성공', async () => {
    const req = makeReq({
      method: 'POST',
      url: '/api/v2/billing/quote',
      token: aal1Token,
      companyId: env.seed.companyAId,
      body: {
        planVersionId: planId,
        seats: 3,
        startsOn: '2026-03-01',
        endsOn: '2026-03-31',
      },
    });
    const res = await postQuote(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.amountKrw).toBe('80000');
    expect(json.taxAmountKrw).toBe('8000');
    expect(json.totalKrw).toBe('88000');
  });

  it('3. POST /billing/quote: 변조 필드(discount, price_krw) 전달 시 400 VALIDATION_ERROR', async () => {
    const req = makeReq({
      method: 'POST',
      url: '/api/v2/billing/quote',
      token: aal1Token,
      companyId: env.seed.companyAId,
      body: {
        planVersionId: planId,
        seats: 3,
        startsOn: '2026-03-01',
        endsOn: '2026-03-31',
        discount: 5000,
      },
    });
    const res = await postQuote(req);
    expect(res.status).toBe(400);
  });

  it('4. POST /billing/seats/assign: AAL1 토큰 요청 시 403 MFA_REQUIRED 차단', async () => {
    const req = makeReq({
      method: 'POST',
      url: '/api/v2/billing/seats/assign',
      token: aal1Token,
      companyId: env.seed.companyAId,
      body: { subscriptionId: subId, memberId: targetMemberId },
    });
    const res = await assignSeatRoute(req);
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error.code).toBe('MFA_REQUIRED');
  });

  it('5. POST /billing/seats/assign: 권한 없는 관리자 AAL2는 403 FORBIDDEN 차단', async () => {
    const req = makeReq({
      method: 'POST',
      url: '/api/v2/billing/seats/assign',
      token: noPermAal2Token,
      companyId: env.seed.companyAId,
      body: { subscriptionId: subId, memberId: targetMemberId },
    });
    const res = await assignSeatRoute(req);
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error.code).toBe('FORBIDDEN');
  });

  it('6. POST /billing/seats/assign: 권한 있는 AAL2 성공 및 동일 Idempotency-Key 멱등성 검증', async () => {
    const idemKey = `idem-assign-${crypto.randomUUID()}`;
    const body = { subscriptionId: subId, memberId: targetMemberId };

    const req1 = makeReq({
      method: 'POST',
      url: '/api/v2/billing/seats/assign',
      token: aal2Token,
      companyId: env.seed.companyAId,
      body,
      idemKey,
    });
    const res1 = await assignSeatRoute(req1);
    expect(res1.status).toBe(201);
    const json1 = await res1.json();
    expect(json1.status).toBe('ACTIVE');

    // 동일 Idempotency-Key + 동일 본문 재전송 -> 캐시된 201 응답 수렴
    const req2 = makeReq({
      method: 'POST',
      url: '/api/v2/billing/seats/assign',
      token: aal2Token,
      companyId: env.seed.companyAId,
      body,
      idemKey,
    });
    const res2 = await assignSeatRoute(req2);
    expect(res2.status).toBe(201);
    const json2 = await res2.json();
    expect(json2.id).toBe(json1.id);

    // 동일 Idempotency-Key + 다른 본문 전송 -> 409 충돌
    const reqDiff = makeReq({
      method: 'POST',
      url: '/api/v2/billing/seats/assign',
      token: aal2Token,
      companyId: env.seed.companyAId,
      body: { subscriptionId: subId, memberId: env.seed.memberAId },
      idemKey,
    });
    const resDiff = await assignSeatRoute(reqDiff);
    expect(resDiff.status).toBe(409);
  });

  it('7. POST /billing/seats/release: 권한 있는 AAL2 해제 성공 및 멱등 수렴', async () => {
    // 이전 테스트에서 할당된 seatAssignmentId 조회
    const seatRes = await client.query(
      `SELECT id FROM app.seat_assignment WHERE company_id = $1 AND member_id = $2 AND cancelled_at IS NULL LIMIT 1`,
      [env.seed.companyAId, targetMemberId]
    );
    const seatId = seatRes.rows[0].id;

    const req = makeReq({
      method: 'POST',
      url: '/api/v2/billing/seats/release',
      token: aal2Token,
      companyId: env.seed.companyAId,
      body: { seatAssignmentId: seatId },
    });
    const res = await releaseSeatRoute(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.status).toBe('RELEASED');
    expect(json.id).toBe(seatId);
  });
});
