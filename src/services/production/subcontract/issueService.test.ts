import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createChainedMockDb } from './testHelpers';
import { issueSubcontractMaterials } from './issueService';

describe('Subcontract Issue Service Unit Tests', () => {
  it('1. 사급 자재 출고 시 본사 창고 차감 및 외주처 창고 가산, 발주서 issued_qty 가 갱신된다', async () => {
    const db = createChainedMockDb({
      'Companies/COMP-TEST/SubcontractOrders/order-01': {
        id: 'order-01',
        no: 'SC-20261104-001',
        warehouse_id: 'wh-sub',
        source_warehouse_id: 'wh-main',
        status: 'DRAFT',
        materials: [
          { item_id: 'mat-01', item_name: '강판 2T', sku_code: 'STL-2T', qty_per_unit: 1, issued_qty: 0, consumed_qty: 0, loss_qty: 0 },
        ],
      },
      'Companies/COMP-TEST/Lists/wh-main/Items/mat-01': {
        id: 'mat-01',
        item_name: '강판 2T',
        sku_code: 'STL-2T',
        quantity: 200,
        price: 1000,
      },
    });

    const result = await issueSubcontractMaterials(
      db,
      'COMP-TEST',
      {
        order_id: 'order-01',
        items: [{ item_id: 'mat-01', qty: 100 }],
      },
      { uid: 'u1' }
    );

    expect(result.status).toBe('ISSUED');
    expect(result.materials[0].issued_qty).toBe(100);

    // 본사 창고 확인: 200 - 100 = 100
    const srcDoc = db.store.get('Companies/COMP-TEST/Lists/wh-main/Items/mat-01');
    expect(srcDoc.quantity).toBe(100);

    // 외주처 창고 확인: 100
    const subDoc = db.store.get('Companies/COMP-TEST/Lists/wh-sub/Items/mat-01');
    expect(subDoc.quantity).toBe(100);
  });

  it('2. 본사 창고 재고 부족 시 출고가 차단된다', async () => {
    const db = createChainedMockDb({
      'Companies/COMP-TEST/SubcontractOrders/order-01': {
        id: 'order-01',
        no: 'SC-20261104-001',
        warehouse_id: 'wh-sub',
        source_warehouse_id: 'wh-main',
        status: 'DRAFT',
        materials: [
          { item_id: 'mat-01', item_name: '강판 2T', sku_code: 'STL-2T', qty_per_unit: 1, issued_qty: 0, consumed_qty: 0, loss_qty: 0 },
        ],
      },
      'Companies/COMP-TEST/Lists/wh-main/Items/mat-01': {
        id: 'mat-01',
        item_name: '강판 2T',
        sku_code: 'STL-2T',
        quantity: 30, // 부족
      },
    });

    await expect(
      issueSubcontractMaterials(
        db,
        'COMP-TEST',
        {
          order_id: 'order-01',
          items: [{ item_id: 'mat-01', qty: 100 }],
        },
        { uid: 'u1' }
      )
    ).rejects.toThrow();
  });
});
