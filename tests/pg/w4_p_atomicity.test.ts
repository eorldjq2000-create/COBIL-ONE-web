import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { initPurchasingDb, withAdmin, type PurchasingTestEnv } from './fixtures/w4_p_db';
import { cleanupTestDb } from './fixtures/pgr3_0_fixture';
import { callFromShortage, callSubmitRequisition } from './fixtures/w4_p_api';

describe('W4-P 구매요청 트랜잭션 원자성 및 동시성 검증', () => {
  let env: PurchasingTestEnv;
  beforeAll(async () => {
    env = await initPurchasingDb('w4_p_atom');
  });
  afterAll(async () => {
    await cleanupTestDb(env?.testDbName);
  });

  const a = () => ({ token: env.tokenA, companyId: env.seed.companyAId });

  it('추천 항목 중 일부가 존재하지 않을 때 전체 롤백 및 DML 0', async () => {
    const validQId = crypto.randomUUID();
    const invalidQId = crypto.randomUUID();

    await withAdmin(env, async (c) => {
      await c.query(
        `INSERT INTO app.purchase_recommendation_queue (
          id, company_id, item_id, recommended_quantity, requirement_date, status
        ) VALUES ($1, $2, $3, 10, '2026-11-10', 'PENDING')`,
        [validQId, env.seed.companyAId, env.seed.itemId]
      );
    });

    const res = await callFromShortage({
      ...a(),
      body: {
        recommendation_ids: [validQId, invalidQId],
      },
    });

    expect(res.status).toBe(404);

    // DML 0 검증: validQId는 여전히 PENDING 상태여야 함
    await withAdmin(env, async (c) => {
      const qRes = await c.query<{ status: string }>(
        `SELECT status FROM app.purchase_recommendation_queue WHERE id = $1`,
        [validQId]
      );
      expect(qRes.rows[0].status).toBe('PENDING');

      const prRes = await c.query<{ cnt: number }>(
        `SELECT count(*)::int AS cnt FROM app.purchase_requisition WHERE company_id = $1`,
        [env.seed.companyAId]
      );
      expect(prRes.rows[0].cnt).toBe(0);
    });
  });

  it('동일 Idempotency-Key 재전송 시 중복 생성 없이 동일 응답 반환', async () => {
    const qId = crypto.randomUUID();
    await withAdmin(env, async (c) => {
      await c.query(
        `INSERT INTO app.purchase_recommendation_queue (
          id, company_id, item_id, recommended_quantity, requirement_date, status
        ) VALUES ($1, $2, $3, 15, '2026-11-10', 'PENDING')`,
        [qId, env.seed.companyAId, env.seed.itemId]
      );
    });

    const idemKey = crypto.randomUUID();
    const payload = {
      recommendation_ids: [qId],
      title: '동시성 멱등성 검증',
    };

    const res1 = await callFromShortage({ ...a(), idemKey, body: payload });
    expect(res1.status).toBe(201);

    const res2 = await callFromShortage({ ...a(), idemKey, body: payload });
    expect(res2.status).toBe(201);
    expect(res2.json.id).toBe(res1.json.id);

    // DB에 1건만 생성되었는지 검증
    await withAdmin(env, async (c) => {
      const prRes = await c.query<{ cnt: number }>(
        `SELECT count(*)::int AS cnt FROM app.purchase_requisition WHERE id = $1`,
        [res1.json.id]
      );
      expect(prRes.rows[0].cnt).toBe(1);
    });
  });

  it('동일 Idempotency-Key에 변조된 본문 요청 시 409 충돌', async () => {
    const qId = crypto.randomUUID();
    await withAdmin(env, async (c) => {
      await c.query(
        `INSERT INTO app.purchase_recommendation_queue (
          id, company_id, item_id, recommended_quantity, requirement_date, status
        ) VALUES ($1, $2, $3, 20, '2026-11-10', 'PENDING')`,
        [qId, env.seed.companyAId, env.seed.itemId]
      );
    });

    const idemKey = crypto.randomUUID();
    const res1 = await callFromShortage({
      ...a(),
      idemKey,
      body: { recommendation_ids: [qId], title: '원본 요청' },
    });
    expect(res1.status).toBe(201);

    const res2 = await callFromShortage({
      ...a(),
      idemKey,
      body: { recommendation_ids: [qId], title: '변조된 요청' },
    });
    expect(res2.status).toBe(409);
  });

  it('구매요청 제출 시 row_version 불일치 시 409 낙관적 잠금 방어', async () => {
    let prId = '';
    await withAdmin(env, async (c) => {
      const prRes = await c.query(
        `INSERT INTO app.purchase_requisition (
          id, company_id, document_no, request_date, status, row_version
        ) VALUES ($1, $2, 'PR-ATOM-01', '2026-11-09', 'DRAFT', 2) RETURNING id`,
        [crypto.randomUUID(), env.seed.companyAId]
      );
      prId = prRes.rows[0].id;
      await c.query(
        `INSERT INTO app.purchase_requisition_line (
          id, company_id, requisition_id, line_no, item_id, quantity
        ) VALUES ($1, $2, $3, 1, $4, 5)`,
        [crypto.randomUUID(), env.seed.companyAId, prId, env.seed.itemId]
      );
    });

    const conflictRes = await callSubmitRequisition(prId, {
      ...a(),
      body: { row_version: 1 }, // 실제 버전은 2
    });
    expect(conflictRes.status).toBe(409);
  });
});
