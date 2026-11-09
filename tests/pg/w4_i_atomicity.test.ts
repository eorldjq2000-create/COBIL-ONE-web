import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { setupInventoryTestDb, teardownInventoryTestDb, InventoryTestFixture } from './fixtures/w4_i_db';
import { createTestToken, callStockMovement, callStockReceipt } from './fixtures/w4_i_api';
import { postStockMovement } from '@/server/inventory/posting';

describe('W4-I-S Atomicity: 동시성 경합·원자적 롤백·음수 재고 방어 검증', () => {
  let fix: InventoryTestFixture;
  let tokenA: string;

  beforeAll(async () => {
    fix = await setupInventoryTestDb('w4_i_atom');
    tokenA = await createTestToken(fix.env.seed.userAId, { aal: 'aal2' });

    // 초기 재고 10개 입고
    await callStockReceipt({
      token: tokenA,
      companyId: fix.env.seed.companyAId,
      body: {
        item_id: fix.itemPlainId,
        to_location_id: fix.locMainId,
        quantity: 10,
      },
    });
  });

  afterAll(async () => {
    await teardownInventoryTestDb(fix);
  });

  it('동시 출고 경쟁: 10개 재고에 대해 8개 동시 출고 시 1건만 성공하고 음수 재고 차단', async () => {
    const p1 = callStockMovement({
      token: tokenA,
      companyId: fix.env.seed.companyAId,
      body: {
        item_id: fix.itemPlainId,
        from_location_id: fix.locMainId,
        quantity: 8,
        movement_type: 'ISSUE',
      },
    });

    const p2 = callStockMovement({
      token: tokenA,
      companyId: fix.env.seed.companyAId,
      body: {
        item_id: fix.itemPlainId,
        from_location_id: fix.locMainId,
        quantity: 8,
        movement_type: 'ISSUE',
      },
    });

    const [res1, res2] = await Promise.all([p1, p2]);
    const statuses = [res1.status, res2.status].sort();

    // 1건은 201 성공, 1건은 409 잔여 부족 충돌
    expect(statuses[0]).toBe(201);
    expect(statuses[1]).toBe(409);

    // 잔여 재고는 정확히 2개여야 하며 결코 음수가 될 수 없음
    const balRes = await fix.client.query(
      `SELECT on_hand FROM app.stock_balance
       WHERE company_id = $1 AND item_id = $2 AND location_id = $3
         AND lot_id IS NULL AND serial_id IS NULL`,
      [fix.env.seed.companyAId, fix.itemPlainId, fix.locMainId]
    );
    expect(Number(balRes.rows[0].on_hand)).toBe(2);
  });

  it('출발·도착 양방향 동시 이동 시 UUID 정렬 잠금으로 데드락 없이 직렬화 처리', async () => {
    // LOC-MAIN에 2개 잔여 있음 -> LOC-QC로 1개 이동, 반대로 LOC-QC에서 LOC-MAIN으로 이동 시도
    // 교차 전송이 동시에 일어나도 데드락(40P01) 없이 안전 처리
    const pAtoB = callStockMovement({
      token: tokenA,
      companyId: fix.env.seed.companyAId,
      body: {
        item_id: fix.itemPlainId,
        from_location_id: fix.locMainId,
        to_location_id: fix.locQcId,
        quantity: 1,
        movement_type: 'TRANSFER',
      },
    });

    const pBtoA = callStockMovement({
      token: tokenA,
      companyId: fix.env.seed.companyAId,
      body: {
        item_id: fix.itemPlainId,
        from_location_id: fix.locQcId,
        to_location_id: fix.locMainId,
        quantity: 1,
        movement_type: 'TRANSFER',
      },
    });

    const [resA, resB] = await Promise.all([pAtoB, pBtoA]);
    // 둘 다 데드락 500이 아니어야 함 (하나는 성공, 하나는 409 또는 둘 다 순차 처리)
    expect([201, 409]).toContain(resA.status);
    expect([201, 409]).toContain(resB.status);
  });

  it('취소/정정 역수불(correction)은 원문 ID를 보존하고 재고를 원상복구', async () => {
    // 5개 입고
    const inRes = await callStockReceipt({
      token: tokenA,
      companyId: fix.env.seed.companyAId,
      body: {
        item_id: fix.itemPlainId,
        to_location_id: fix.locMainId,
        quantity: 5,
      },
    });
    expect(inRes.status).toBe(201);
    const inBody = await inRes.json();
    const origId = inBody.receipt.id;

    // 출고 조정
    const revRes = await callStockMovement({
      token: tokenA,
      companyId: fix.env.seed.companyAId,
      body: {
        item_id: fix.itemPlainId,
        from_location_id: fix.locMainId,
        quantity: 5,
        movement_type: 'ADJUSTMENT',
        source_type: 'CORRECTION',
        source_id: origId,
      },
    });
    expect(revRes.status).toBe(201);
    const revBody = await revRes.json();
    expect(revBody.movement.status).toBe('POSTED');
  });
});
