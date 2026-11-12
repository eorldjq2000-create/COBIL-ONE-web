import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { initTestDb, cleanupTestDb, adminConfig, TestEnv } from './fixtures/pgr3_0_fixture';
import { fetchBillingRights } from '@/server/billing/rights';

describe('W4-B-S Rights: 권리 및 좌석/토큰 읽기 계약 테스트', () => {
  let env: TestEnv;
  let client: Client;

  beforeAll(async () => {
    env = await initTestDb('w4_rights');
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
  });

  afterAll(async () => {
    if (client) await client.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('1. 활성 구독·정상 권리·좌석 할당·토큰 잔액이 모두 있는 멤버의 권리 조회 성공', async () => {
    const compId = env.seed.companyAId;
    const memId = env.seed.memberAId;
    const planId = crypto.randomUUID();
    const billingId = crypto.randomUUID();
    const subId = crypto.randomUUID();

    await client.query(`INSERT INTO app.billing_account (id, company_id) VALUES ($1, $2)`, [billingId, compId]);
    await client.query(
      `INSERT INTO app.plan_version (id, company_id, plan_code, version_no, price_krw, features, valid_from)
       VALUES ($1, $2, 'STANDARD_10', 1, 50000, '{"maxStaff": 10, "maxLists": 1000}', '2026-01-01')`,
      [planId, compId]
    );
    await client.query(
      `INSERT INTO app.subscription (id, company_id, billing_account_id, plan_version_id, starts_on, ends_on, status)
       VALUES ($1, $2, $3, $4, CURRENT_DATE - 1, CURRENT_DATE + 30, 'ACTIVE')`,
      [subId, compId, billingId, planId]
    );
    await client.query(
      `INSERT INTO app.entitlement (id, company_id, subscription_id, feature_code, limit_value, valid_from, valid_to)
       VALUES ($1, $2, $3, 'hr', NULL, clock_timestamp() - interval '1 hour', clock_timestamp() + interval '30 days')`,
      [crypto.randomUUID(), compId, subId]
    );
    await client.query(
      `INSERT INTO app.seat_assignment (id, company_id, subscription_id, member_id, assigned_at)
       VALUES ($1, $2, $3, $4, clock_timestamp() - interval '1 hour')`,
      [crypto.randomUUID(), compId, subId, memId]
    );
    await client.query(
      `INSERT INTO app.token_ledger (id, company_id, event_type, amount, source_type, source_id, idempotency_key)
       VALUES ($1, $2, 'GRANT', 5000, 'ADMIN', $3, $4)`,
      [crypto.randomUUID(), compId, crypto.randomUUID(), `grant-${crypto.randomUUID()}`]
    );

    const rights = await fetchBillingRights(client as any, compId, memId);

    expect(rights).toBeDefined();
    expect(rights.companyId).toBe(compId);
    expect(rights.memberId).toBe(memId);
    expect(rights.subscription).not.toBeNull();
    expect(rights.subscription?.status).toBe('ACTIVE');
    expect(rights.subscription?.planCode).toBe('STANDARD_10');
    expect(rights.subscription?.maxStaff).toBe(10);
    expect(rights.subscription?.maxLists).toBe(1000);
    expect(rights.subscription?.planVersionId).toBe(planId);
    expect(rights.seatAssigned).toBe(true);
    expect(rights.modules.hr?.status).toBe('ACTIVE');
    expect(rights.aiTokenBalance).toBe(5000);
  });

  it('2. 구독이 아예 없는 회사의 권리 조회 시 subscription=null, seatAssigned=false, 빈 modules', async () => {
    const compB = env.seed.companyBId;
    const memB = env.seed.memberBId;

    const rights = await fetchBillingRights(client as any, compB, memB);

    expect(rights.companyId).toBe(compB);
    expect(rights.memberId).toBe(memB);
    expect(rights.subscription).toBeNull();
    expect(rights.seatAssigned).toBe(false);
    expect(rights.modules).toEqual({});
    expect(rights.maxStaff).toBeNull();
    expect(rights.maxLists).toBeNull();
  });

  it('3. 만료된 구독(ends_on < today)은 EXPIRED 상태가 되고 모듈도 만료 처리', async () => {
    const comp = crypto.randomUUID();
    const mem = crypto.randomUUID();
    const user = crypto.randomUUID();
    await client.query(`INSERT INTO app.company (id, company_code, legal_name) VALUES ($1, 'EXP_CO', '만료회사')`, [comp]);
    await client.query(`INSERT INTO app.member (id, company_id, auth_user_id, display_name, status) VALUES ($1, $2, $3, '회원', 'ACTIVE')`, [mem, comp, user]);
    await client.query(`INSERT INTO app.membership (id, company_id, member_id, status, valid_from) VALUES ($1, $2, $3, 'ACTIVE', CURRENT_DATE - 100)`, [crypto.randomUUID(), comp, mem]);

    const billing = crypto.randomUUID();
    const plan = crypto.randomUUID();
    const sub = crypto.randomUUID();
    await client.query(`INSERT INTO app.billing_account (id, company_id) VALUES ($1, $2)`, [billing, comp]);
    await client.query(
      `INSERT INTO app.plan_version (id, company_id, plan_code, version_no, price_krw, features, valid_from)
       VALUES ($1, $2, 'EXPIRED_PLAN', 1, 10000, '{"maxStaff": 5}', '2025-01-01')`,
      [plan, comp]
    );
    await client.query(
      `INSERT INTO app.subscription (id, company_id, billing_account_id, plan_version_id, starts_on, ends_on, status)
       VALUES ($1, $2, $3, $4, CURRENT_DATE - 30, CURRENT_DATE - 1, 'ACTIVE')`,
      [sub, comp, billing, plan]
    );
    await client.query(
      `INSERT INTO app.entitlement (id, company_id, subscription_id, feature_code, valid_from)
       VALUES ($1, $2, $3, 'sales', clock_timestamp() - interval '30 days')`,
      [crypto.randomUUID(), comp, sub]
    );

    const rights = await fetchBillingRights(client as any, comp, mem);
    expect(rights.subscription?.status).toBe('EXPIRED');
    expect(rights.modules.sales?.status).toBe('EXPIRED');
  });

  it('4. 좌석이 할당되지 않은 멤버는 seatAssigned=false', async () => {
    const rights = await fetchBillingRights(client as any, env.seed.companyAId, env.readOnlyMemberId);
    expect(rights.seatAssigned).toBe(false);
  });

  it('5. 해제된(released_at 과거) 좌석은 seatAssigned=false', async () => {
    const relMemId = crypto.randomUUID();
    const relUserId = crypto.randomUUID();
    await client.query(`INSERT INTO app.member (id, company_id, auth_user_id, display_name, status) VALUES ($1, $2, $3, '해제회원', 'ACTIVE')`, [relMemId, env.seed.companyAId, relUserId]);
    await client.query(`INSERT INTO app.membership (id, company_id, member_id, status, valid_from) VALUES ($1, $2, $3, 'ACTIVE', CURRENT_DATE)`, [crypto.randomUUID(), env.seed.companyAId, relMemId]);

    const subRes = await client.query(`SELECT id FROM app.subscription WHERE company_id = $1 AND cancelled_at IS NULL LIMIT 1`, [env.seed.companyAId]);
    const subId = subRes.rows[0].id;

    await client.query(
      `INSERT INTO app.seat_assignment (id, company_id, subscription_id, member_id, assigned_at, released_at)
       VALUES ($1, $2, $3, $4, clock_timestamp() - interval '2 days', clock_timestamp() - interval '1 hour')`,
      [crypto.randomUUID(), env.seed.companyAId, subId, relMemId]
    );

    const rights = await fetchBillingRights(client as any, env.seed.companyAId, relMemId);
    expect(rights.seatAssigned).toBe(false);
  });

  it('6. 취소(cancelled_at IS NOT NULL)된 구독·권리는 결과에서 철저히 배제', async () => {
    const comp = crypto.randomUUID();
    const mem = crypto.randomUUID();
    const user = crypto.randomUUID();
    await client.query(`INSERT INTO app.company (id, company_code, legal_name) VALUES ($1, 'CANC_CO', '취소회사')`, [comp]);
    await client.query(`INSERT INTO app.member (id, company_id, auth_user_id, display_name, status) VALUES ($1, $2, $3, '취소회원', 'ACTIVE')`, [mem, comp, user]);
    await client.query(`INSERT INTO app.membership (id, company_id, member_id, status, valid_from) VALUES ($1, $2, $3, 'ACTIVE', CURRENT_DATE)`, [crypto.randomUUID(), comp, mem]);

    const billing = crypto.randomUUID();
    const plan = crypto.randomUUID();
    const sub = crypto.randomUUID();
    await client.query(`INSERT INTO app.billing_account (id, company_id) VALUES ($1, $2)`, [billing, comp]);
    await client.query(
      `INSERT INTO app.plan_version (id, company_id, plan_code, version_no, price_krw, features, valid_from)
       VALUES ($1, $2, 'CANCELLED_PLAN', 1, 10000, '{"maxStaff": 5}', '2025-01-01')`,
      [plan, comp]
    );
    await client.query(
      `INSERT INTO app.subscription (id, company_id, billing_account_id, plan_version_id, starts_on, ends_on, status, cancelled_at, cancelled_by, cancel_reason)
       VALUES ($1, $2, $3, $4, CURRENT_DATE - 1, CURRENT_DATE + 30, 'ACTIVE', clock_timestamp(), $5, '테스트 취소')`,
      [sub, comp, billing, plan, user]
    );

    const rights = await fetchBillingRights(client as any, comp, mem);
    expect(rights.subscription).toBeNull();
  });
});
