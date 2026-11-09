import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { initSalesTestDb, cleanupSalesTestDb, withSalesAdmin, type SalesTestEnv } from './fixtures/w4_s_db';
import {
  callCreateSalesOrder,
  callConvertQuotation,
} from './fixtures/w4_s_api';

describe('W4 S-S: 견적·수주 원자성 및 동시성 트랜잭션 무결성', () => {
  let env: SalesTestEnv;

  beforeAll(async () => {
    env = await initSalesTestDb('w4_s_atom');
  });

  afterAll(async () => {
    await cleanupSalesTestDb(env);
  });

  const optA = () => ({
    token: env.tokenA,
    companyId: env.seed.companyAId,
    branchId: env.seed.branchAId,
  });

  it('복수 행 중 유효하지 않은 행 포함 시 전체 수주 생성 롤백 (DML 0건)', async () => {
    const badRes = await callCreateSalesOrder({
      ...optA(),
      body: {
        party_id: env.seed.partyId,
        lines: [
          { item_id: env.seed.itemId, quantity: 2, unit_price: 10000 },
          { item_id: crypto.randomUUID(), quantity: 1, unit_price: 5000 },
        ],
      },
    });

    expect(badRes.status).toBe(400);

    // DB에 해당 수주 헤더나 행이 생성되지 않았음을 직접 단언
    await withSalesAdmin(env, async (c) => {
      const checkRes = await c.query(
        `SELECT count(*)::int AS count FROM app.sales_order WHERE company_id = $1 AND party_id = $2`,
        [env.seed.companyAId, env.seed.partyId]
      );
      expect(checkRes.rows[0].count).toBe(0);
    });
  });

  it('동일 견적에 대한 동시 수주 전환 시 오직 1건만 성공하고 나머지는 충돌 거부', async () => {
    let quoteId: string;
    await withSalesAdmin(env, async (c) => {
      const qRes = await c.query(
        `INSERT INTO app.sales_quotation (
          id, company_id, branch_id, document_no, party_id, quotation_date, status, total_supply_krw, total_amount_krw
        ) VALUES ($1, $2, $3, 'SQ-ATOM-001', $4, CURRENT_DATE, 'DRAFT', 20000, 22000) RETURNING id`,
        [crypto.randomUUID(), env.seed.companyAId, env.seed.branchAId, env.seed.partyId]
      );
      quoteId = qRes.rows[0].id;

      await c.query(
        `INSERT INTO app.sales_quotation_line (
          id, company_id, branch_id, quotation_id, line_no, item_id, quantity, unit_price
        ) VALUES ($1, $2, $3, $4, 1, $5, 2, 10000)`,
        [crypto.randomUUID(), env.seed.companyAId, env.seed.branchAId, quoteId, env.seed.itemId]
      );
    });

    const [res1, res2] = await Promise.all([
      callConvertQuotation(quoteId!, { ...optA(), body: { delivery_due_date: '2026-12-01' } }),
      callConvertQuotation(quoteId!, { ...optA(), body: { delivery_due_date: '2026-12-01' } }),
    ]);

    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([201, 409]);

    // 전환된 견적의 상태가 ACCEPTED이고 수주가 1건만 생성되었는지 단언
    await withSalesAdmin(env, async (c) => {
      const qRes = await c.query(`SELECT status FROM app.sales_quotation WHERE id = $1`, [quoteId]);
      expect(qRes.rows[0].status).toBe('ACCEPTED');

      const soRes = await c.query(
        `SELECT count(*)::int AS count FROM app.sales_order WHERE company_id = $1 AND party_id = $2`,
        [env.seed.companyAId, env.seed.partyId]
      );
      expect(soRes.rows[0].count).toBe(1);
    });
  });

  it('수량 0 또는 음수 단가 입력 시 유효성 검증 실패 (400)', async () => {
    const resZero = await callCreateSalesOrder({
      ...optA(),
      body: {
        party_id: env.seed.partyId,
        lines: [{ item_id: env.seed.itemId, quantity: 0, unit_price: 1000 }],
      },
    });
    expect(resZero.status).toBe(400);

    const resNeg = await callCreateSalesOrder({
      ...optA(),
      body: {
        party_id: env.seed.partyId,
        lines: [{ item_id: env.seed.itemId, quantity: 1, unit_price: -500 }],
      },
    });
    expect(resNeg.status).toBe(400);
  });
});
