import { describe, it, expect } from 'vitest';
import { createChainedMockDb } from './testHelpers';
import { receiveSubcontractGoods } from './receiveService';
import { checkMaterialBalance } from '@/lib/production/subcontract/subcontractInvariants';

describe('Subcontract Receive Service Unit Tests', () => {
  it('1. 가공품 입고 시 본사 창고 완제품 가산, 외주처 창고 소요자재/손실 차감, 영수증 생성', async () => {
    const db = createChainedMockDb({
      'Companies/COMP-TEST/SubcontractOrders/order-01': {
        id: 'order-01',
        no: 'SC-20261104-001',
        qty: 100,
        received_qty: 0,
        defect_qty: 0,
        unit_price: 1200,
        item_id: 'prod-01',
        item_name: '브래킷A',
        sku_code: 'BRK-A',
        warehouse_id: 'wh-sub',
        source_warehouse_id: 'wh-main',
        status: 'ISSUED',
        materials: [
          { item_id: 'mat-01', item_name: '강판 2T', sku_code: 'STL-2T', qty_per_unit: 1, issued_qty: 100, consumed_qty: 0, loss_qty: 0 },
        ],
      },
      'Companies/COMP-TEST/Lists/wh-sub/Items/mat-01': {
        id: 'mat-01',
        item_name: '강판 2T',
        sku_code: 'STL-2T',
        quantity: 100,
      },
      'Companies/COMP-TEST/Lists/wh-main/Items/prod-01': {
        id: 'prod-01',
        item_name: '브래킷A',
        sku_code: 'BRK-A',
        quantity: 0,
      },
    });

    const result = await receiveSubcontractGoods(
      db,
      'COMP-TEST',
      {
        order_id: 'order-01',
        good_qty: 95,
        defect_qty: 3,
        loss_by_material: { 'mat-01': 2 },
      },
      { uid: 'u1' }
    );

    // 1) 발주서 상태 및 수량 검증
    expect(result.order.status).toBe('PARTIAL_RECEIVED');
    expect(result.order.received_qty).toBe(95);
    expect(result.order.defect_qty).toBe(3);

    // 2) 완제품 본사 창고 재고: 95개
    const finishedItem = db.store.get('Companies/COMP-TEST/Lists/wh-main/Items/prod-01');
    expect(finishedItem.quantity).toBe(95);

    // 3) 외주처 소요: 95 + 3 = 98개 소요, 손실: 2개 -> 차감 100개 -> 잔여 0개
    const subMatItem = db.store.get('Companies/COMP-TEST/Lists/wh-sub/Items/mat-01');
    expect(subMatItem.quantity).toBe(0);

    // 4) 불변식 검증: issued = consumed + loss + subStock
    const mat = result.order.materials[0];
    const balance = checkMaterialBalance(mat, subMatItem.quantity);
    expect(balance.isBalanced).toBe(true);
    expect(mat.consumed_qty).toBe(98);
    expect(mat.loss_qty).toBe(2);
  });

  it('2. 발주 수량을 초과하는 입고 시도시 409 에러로 거절된다', async () => {
    const db = createChainedMockDb({
      'Companies/COMP-TEST/SubcontractOrders/order-01': {
        id: 'order-01',
        no: 'SC-20261104-001',
        qty: 100,
        received_qty: 95,
        defect_qty: 3,
        status: 'PARTIAL_RECEIVED',
        materials: [
          { item_id: 'mat-01', item_name: '강판 2T', sku_code: 'STL-2T', qty_per_unit: 1, issued_qty: 100, consumed_qty: 98, loss_qty: 0 },
        ],
      },
    });

    // 잔여 2개인데 5개 입고 시도 -> 409 거절
    await expect(
      receiveSubcontractGoods(
        db,
        'COMP-TEST',
        {
          order_id: 'order-01',
          good_qty: 5,
        },
        { uid: 'u1' }
      )
    ).rejects.toThrow();
  });
});
