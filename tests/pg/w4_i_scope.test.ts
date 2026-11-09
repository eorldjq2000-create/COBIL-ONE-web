import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { setupInventoryTestDb, teardownInventoryTestDb, InventoryTestFixture } from './fixtures/w4_i_db';
import { createTestToken, callStockReceipt, callStockMovement, callSaveCountLines } from './fixtures/w4_i_api';

describe('W4 I-S Tenant & Scope Guard (HTTP + PG)', () => {
  let fix: InventoryTestFixture;
  let tokenA: string;
  let tokenB: string;

  beforeAll(async () => {
    fix = await setupInventoryTestDb('w4_i_scope');
    tokenA = await createTestToken(fix.env.seed.userAId, { aal: 'aal2' });
    tokenB = await createTestToken(fix.userBId, { aal: 'aal2' });
  });

  afterAll(async () => {
    await teardownInventoryTestDb(fix);
  });

  it('다른 회사(Company B)의 품목으로 Company A에 입고 시도 시 거부되어야 한다', async () => {
    const res = await callStockReceipt({
      token: tokenA,
      companyId: fix.env.seed.companyAId,
      body: {
        movement_date: '2026-11-09',
        lines: [
          {
            item_id: fix.itemBId, // Company B의 품목
            location_id: fix.locMainId,
            received_quantity: 10,
            accepted_quantity: 10,
          },
        ],
      },
    });

    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error.code).toBe('ITEM_NOT_FOUND');
    expect(body.error.message).toContain('품목을 찾을 수 없습니다');

    // PG 불변 검증
    const checkB = await fix.client.query(
      `SELECT count(*) FROM app.stock_balance WHERE company_id = $1`,
      [fix.companyBId]
    );
    expect(Number(checkB.rows[0].count)).toBe(0);
  });

  it('다른 회사(Company B)의 보관위치로 Company A 재고 이동 시도 시 거부되어야 한다', async () => {
    const res = await callStockMovement({
      token: tokenA,
      companyId: fix.env.seed.companyAId,
      body: {
        item_id: fix.itemPlainId,
        from_location_id: fix.locMainId,
        to_location_id: fix.locBId, // Company B의 위치
        quantity: 5,
        movement_type: 'TRANSFER',
        movement_date: '2026-11-09',
      },
    });

    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error.code).toBe('LOCATION_NOT_FOUND');
    expect(body.error.message).toContain('유효하지 않은 위치');

    // PG 불변 검증: Company A 및 B에 수불 0건
    const mvCount = await fix.client.query(`SELECT count(*) FROM app.stock_movement`);
    expect(Number(mvCount.rows[0].count)).toBe(0);
  });

  it('Company B 사용자가 Company A의 재고 실사 전표 행을 조작하려 하면 거부되어야 한다', async () => {
    const countAId = crypto.randomUUID();
    await fix.client.query(
      `INSERT INTO app.inventory_count (
        id, company_id, branch_id, document_no, warehouse_id, count_date, status
      ) VALUES ($1, $2, $3, 'CNT-SCOPE-01', $4, CURRENT_DATE, 'DRAFT')`,
      [countAId, fix.env.seed.companyAId, fix.env.seed.branchAId, fix.warehouseId]
    );

    const res = await callSaveCountLines(countAId, {
      token: tokenB, // Company B 사용자 토큰
      companyId: fix.companyBId,
      body: {
        lines: [
          {
            location_id: fix.locBId,
            item_id: fix.itemBId,
            counted_quantity: 999,
          },
        ],
      },
    });

    // Company B 컨텍스트에서는 Company A의 실사 전표를 찾을 수 없음
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error.code).toBe('COUNT_NOT_FOUND');
    expect(body.error.message).toContain('실사 문서를 찾을 수 없습니다');

    // 실사 행 생성 0건 확인
    const linesCheck = await fix.client.query(
      `SELECT count(*) FROM app.inventory_count_line WHERE inventory_count_id = $1`,
      [countAId]
    );
    expect(Number(linesCheck.rows[0].count)).toBe(0);
  });
});
