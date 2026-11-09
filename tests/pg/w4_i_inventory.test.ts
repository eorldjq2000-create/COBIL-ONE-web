import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { setupInventoryTestDb, teardownInventoryTestDb, InventoryTestFixture } from './fixtures/w4_i_db';
import { createTestToken, callStockReceipt, callGetSummary, callMasterAction } from './fixtures/w4_i_api';

describe('W4 I-S Inventory Domain & Summary & Master Actions (HTTP + PG)', () => {
  let fix: InventoryTestFixture;
  let tokenA: string;

  beforeAll(async () => {
    fix = await setupInventoryTestDb('w4_i_inv');
    tokenA = await createTestToken(fix.env.seed.userAId, { aal: 'aal2' });
  });

  afterAll(async () => {
    await teardownInventoryTestDb(fix);
  });

  it('재고 부족(Shortage) 요약 조회: 안전재고 미달 품목이 정확히 집계되어야 한다', async () => {
    const res = await callGetSummary({
      token: tokenA,
      companyId: fix.env.seed.companyAId,
      search: { type: 'shorts' },
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.summary).toBeDefined();
    expect(body.summary.shorts).toBeDefined();
    expect(Array.isArray(body.summary.shorts)).toBe(true);

    const plainShort = body.summary.shorts.find((s: any) => s.item_id === fix.itemPlainId);
    expect(plainShort).toBeDefined();
    expect(plainShort.safety_stock_qty).toBe(10);
    expect(plainShort.shortage_qty).toBe(10);
  });

  it('창고별 재고 요약 조회: 정상적으로 창고 현황을 반환해야 한다', async () => {
    const res = await callGetSummary({
      token: tokenA,
      companyId: fix.env.seed.companyAId,
      search: { type: 'warehouse', warehouse_id: fix.warehouseId },
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.summary).toBeDefined();
    expect(body.summary.warehouse_summary).toBeDefined();
    expect(body.summary.warehouse_summary.length).toBeGreaterThanOrEqual(1);
    expect(body.summary.warehouse_summary[0].warehouse_id).toBe(fix.warehouseId);
  });

  it('시리얼 추적 품목 입고 후 시리얼 원장(Serial Ledger) 요약 조회 확인', async () => {
    const sn1 = `SN-INV-${Date.now()}-1`;
    const sn2 = `SN-INV-${Date.now()}-2`;

    const receiptRes = await callStockReceipt({
      token: tokenA,
      companyId: fix.env.seed.companyAId,
      body: {
        movement_date: '2026-11-09',
        lines: [
          {
            item_id: fix.itemSerialId,
            location_id: fix.locMainId,
            received_quantity: 2,
            accepted_quantity: 2,
            rejected_quantity: 0,
            serial_numbers: [sn1, sn2],
          },
        ],
      },
    });

    expect(receiptRes.status).toBe(201);

    const summaryRes = await callGetSummary({
      token: tokenA,
      companyId: fix.env.seed.companyAId,
      search: { type: 'serials', item_id: fix.itemSerialId },
    });

    expect(summaryRes.status).toBe(200);
    const body = await summaryRes.json();
    expect(body.summary).toBeDefined();
    expect(body.summary.serials).toBeDefined();
    const serialNos = body.summary.serials.map((s: any) => s.serial_no);
    expect(serialNos).toContain(sn1);
    expect(serialNos).toContain(sn2);
  });

  it('마스터 액션: 현재고가 존재하는 품목 비활성화 시도 시 409 거부되어야 한다', async () => {
    const res = await callMasterAction({
      token: tokenA,
      companyId: fix.env.seed.companyAId,
      body: {
        action: 'DEACTIVATE_ITEM',
        item_id: fix.itemSerialId, // 앞선 테스트에서 2개 입고되어 재고 보유
      },
    });

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error.code).toBe('ITEM_HAS_STOCK');
    expect(body.error.message).toContain('현재고가 존재하는');
  });

  it('마스터 액션: 재고가 0인 품목은 정상적으로 비활성화(cancelled_at 설정)되어야 한다', async () => {
    const unusedItemId = crypto.randomUUID();
    await fix.client.query(
      `INSERT INTO app.item (id, company_id, sku, name, base_uom_id, tracking_type)
       VALUES ($1, $2, 'SKU-TEMP-01', '미사용품목', $3, 'NONE')`,
      [unusedItemId, fix.env.seed.companyAId, fix.env.seed.uomId]
    );

    const res = await callMasterAction({
      token: tokenA,
      companyId: fix.env.seed.companyAId,
      body: {
        action: 'DEACTIVATE_ITEM',
        item_id: unusedItemId,
      },
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.result.success).toBe(true);

    const itemCheck = await fix.client.query(
      `SELECT cancelled_at FROM app.item WHERE id = $1`,
      [unusedItemId]
    );
    expect(itemCheck.rows[0].cancelled_at).not.toBeNull();
  });
});
