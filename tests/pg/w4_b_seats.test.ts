import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { initTestDb, cleanupTestDb, adminConfig, TestEnv } from './fixtures/pgr3_0_fixture';
import { assignSeat, releaseSeat } from '@/server/billing/seats';

describe('W4-B-S Seats: 좌석 할당·해제 및 동시성 경쟁 제어 테스트', () => {
  let env: TestEnv;
  let clientA: Client;
  let clientB: Client;

  beforeAll(async () => {
    env = await initTestDb('w4_seats');
    clientA = new Client({ ...adminConfig, database: env.testDbName });
    clientB = new Client({ ...adminConfig, database: env.testDbName });
    await clientA.connect();
    await clientB.connect();
  });

  afterAll(async () => {
    if (clientA) await clientA.end();
    if (clientB) await clientB.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('1. 잔여 1좌석에 두 멤버가 동시 할당 시도 시 1명만 성공하고 1명은 한도 초과(409) 실패', async () => {
    const compId = env.seed.companyAId;
    const planId = crypto.randomUUID();
    const billingId = crypto.randomUUID();
    const subId = crypto.randomUUID();

    // 1좌석 제한 플랜 생성
    await clientA.query(`INSERT INTO app.billing_account (id, company_id) VALUES ($1, $2)`, [billingId, compId]);
    await clientA.query(
      `INSERT INTO app.plan_version (id, company_id, plan_code, version_no, price_krw, features, valid_from)
       VALUES ($1, $2, 'SINGLE_SEAT', 1, 10000, '{"maxStaff": 1}', '2026-01-01')`,
      [planId, compId]
    );
    await clientA.query(
      `INSERT INTO app.subscription (id, company_id, billing_account_id, plan_version_id, starts_on, ends_on, status)
       VALUES ($1, $2, $3, $4, CURRENT_DATE - 1, CURRENT_DATE + 30, 'ACTIVE')`,
      [subId, compId, billingId, planId]
    );

    // 경쟁할 두 멤버 생성
    const mem1 = crypto.randomUUID();
    const user1 = crypto.randomUUID();
    const mem2 = crypto.randomUUID();
    const user2 = crypto.randomUUID();
    await clientA.query(`INSERT INTO app.member (id, company_id, auth_user_id, display_name, status) VALUES ($1, $2, $3, '멤버1', 'ACTIVE'), ($4, $2, $5, '멤버2', 'ACTIVE')`, [mem1, compId, user1, mem2, user2]);
    await clientA.query(`INSERT INTO app.membership (id, company_id, member_id, status, valid_from) VALUES ($1, $2, $3, 'ACTIVE', CURRENT_DATE), ($4, $2, $5, 'ACTIVE', CURRENT_DATE)`, [crypto.randomUUID(), compId, mem1, crypto.randomUUID(), mem2]);

    // 두 클라이언트로 트랜잭션 내 동시 실행
    const runAssign = async (c: Client, memberId: string) => {
      await c.query('BEGIN');
      try {
        const res = await assignSeat(c as any, compId, { subscriptionId: subId, memberId });
        await c.query('COMMIT');
        return { success: true, res };
      } catch (err: any) {
        await c.query('ROLLBACK');
        return { success: false, code: err?.code, message: err?.message };
      }
    };

    const [res1, res2] = await Promise.all([
      runAssign(clientA, mem1),
      runAssign(clientB, mem2),
    ]);

    const successes = [res1, res2].filter((r) => r.success);
    const failures = [res1, res2].filter((r) => !r.success);

    expect(successes.length).toBe(1);
    expect(failures.length).toBe(1);
    expect(failures[0].code).toBe('SEAT_LIMIT_EXCEEDED');

    // DB 실물 확인: 정확히 1개 행만 존재
    const countRes = await clientA.query(
      `SELECT count(*)::int AS cnt FROM app.seat_assignment WHERE company_id = $1 AND subscription_id = $2`,
      [compId, subId]
    );
    expect(countRes.rows[0].cnt).toBe(1);
  });

  it('2. 동일 멤버의 중복 할당 요청은 409 거부', async () => {
    const compId = env.seed.companyAId;
    const planId = crypto.randomUUID();
    const billingId = crypto.randomUUID();
    const subId = crypto.randomUUID();
    const memId = crypto.randomUUID();
    const userId = crypto.randomUUID();

    await clientA.query(
      `INSERT INTO app.billing_account (id, company_id) VALUES ($1, $2) ON CONFLICT (company_id) DO NOTHING`,
      [billingId, compId]
    );
    const actualBillingRes = await clientA.query(`SELECT id FROM app.billing_account WHERE company_id = $1`, [compId]);
    const actualBillingId = actualBillingRes.rows[0].id;

    await clientA.query(
      `INSERT INTO app.plan_version (id, company_id, plan_code, version_no, price_krw, features, valid_from)
       VALUES ($1, $2, 'MULTI_SEAT', 1, 10000, '{"maxStaff": 10}', '2026-01-01')`,
      [planId, compId]
    );
    await clientA.query(
      `INSERT INTO app.subscription (id, company_id, billing_account_id, plan_version_id, starts_on, ends_on, status)
       VALUES ($1, $2, $3, $4, CURRENT_DATE - 1, CURRENT_DATE + 30, 'ACTIVE')`,
      [subId, compId, actualBillingId, planId]
    );
    await clientA.query(`INSERT INTO app.member (id, company_id, auth_user_id, display_name, status) VALUES ($1, $2, $3, '중복멤버', 'ACTIVE')`, [memId, compId, userId]);
    await clientA.query(`INSERT INTO app.membership (id, company_id, member_id, status, valid_from) VALUES ($1, $2, $3, 'ACTIVE', CURRENT_DATE)`, [crypto.randomUUID(), compId, memId]);

    // 첫 할당 성공
    const first = await assignSeat(clientA as any, compId, { subscriptionId: subId, memberId: memId });
    expect(first.status).toBe('ACTIVE');

    // 두 번째 할당 시도 시 409 거부
    await expect(
      assignSeat(clientA as any, compId, { subscriptionId: subId, memberId: memId })
    ).rejects.toMatchObject({ code: 'SEAT_ALREADY_ASSIGNED' });
  });

  it('3. 좌석 정상 해제 및 재해제 시 멱등 수렴 확인', async () => {
    const compId = env.seed.companyAId;
    const planId = crypto.randomUUID();
    const subId = crypto.randomUUID();
    const memId = crypto.randomUUID();
    const userId = crypto.randomUUID();

    const actualBillingRes = await clientA.query(`SELECT id FROM app.billing_account WHERE company_id = $1`, [compId]);
    const actualBillingId = actualBillingRes.rows[0].id;

    await clientA.query(
      `INSERT INTO app.plan_version (id, company_id, plan_code, version_no, price_krw, features, valid_from)
       VALUES ($1, $2, 'RELEASE_PLAN', 1, 10000, '{"maxStaff": 5}', '2026-01-01')`,
      [planId, compId]
    );
    await clientA.query(
      `INSERT INTO app.subscription (id, company_id, billing_account_id, plan_version_id, starts_on, ends_on, status)
       VALUES ($1, $2, $3, $4, CURRENT_DATE - 1, CURRENT_DATE + 30, 'ACTIVE')`,
      [subId, compId, actualBillingId, planId]
    );

    await clientA.query(`INSERT INTO app.member (id, company_id, auth_user_id, display_name, status) VALUES ($1, $2, $3, '해제테스트멤버', 'ACTIVE')`, [memId, compId, userId]);
    await clientA.query(`INSERT INTO app.membership (id, company_id, member_id, status, valid_from) VALUES ($1, $2, $3, 'ACTIVE', CURRENT_DATE)`, [crypto.randomUUID(), compId, memId]);

    // 할당
    const assigned = await assignSeat(clientA as any, compId, { subscriptionId: subId, memberId: memId });
    expect(assigned.status).toBe('ACTIVE');

    // 1차 해제
    const released1 = await releaseSeat(clientA as any, compId, { seatAssignmentId: assigned.id });
    expect(released1.status).toBe('RELEASED');
    expect(released1.releasedAt).not.toBeNull();

    // 2차 해제 (재시도 시 에러 없이 동일 결과 수렴)
    const released2 = await releaseSeat(clientA as any, compId, { seatAssignmentId: assigned.id });
    expect(released2.status).toBe('RELEASED');
    expect(released2.id).toBe(assigned.id);
  });

  it('4. 다른 회사의 memberId 또는 subscriptionId 전달 시 격리 방어', async () => {
    const compA = env.seed.companyAId;
    const compB = env.seed.companyBId;
    const memB = env.seed.memberBId;

    const subRes = await clientA.query(`SELECT id FROM app.subscription WHERE company_id = $1 AND cancelled_at IS NULL LIMIT 1`, [compA]);
    const subId = subRes.rows[0].id;

    // 회사 A의 구독에 회사 B 멤버를 할당하려고 시도
    await expect(
      assignSeat(clientA as any, compA, { subscriptionId: subId, memberId: memB })
    ).rejects.toMatchObject({ code: 'INVALID_MEMBER' });
  });
});
