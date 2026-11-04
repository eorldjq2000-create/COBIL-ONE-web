import { describe, it, expect, vi } from 'vitest';
import { createChainedMockDb } from './testHelpers';
import { getSubcontractorBalance } from './balanceService';

describe('Subcontract Balance Service Unit Tests', () => {
  it('1. 외주처 가상 창고 자재 잔량과 미정산 금액을 정확히 집계한다', async () => {
    const db = createChainedMockDb({
      'Companies/COMP-TEST/Inventory_Lists/wh-sub': {
        kind: 'SUBCONTRACTOR',
        subcontractor_id: 'sub-01',
        is_deleted: false,
      },
      'Companies/COMP-TEST/Lists/wh-sub/Items/mat-01': {
        item_name: '강판 2T',
        sku_code: 'STL-2T',
        quantity: 25,
        is_deleted: false,
      },
      'Companies/COMP-TEST/Lists/wh-sub/Items/mat-02': {
        item_name: '도금액 A',
        sku_code: 'CHM-01',
        quantity: 10,
        is_deleted: false,
      },
      // 100개 입고, 단가 1,000원 -> 정산예정 100,000원, 이미 60,000원 정산됨 -> 미정산 40,000원
      'Companies/COMP-TEST/SubcontractOrders/order-01': {
        subcontractor_id: 'sub-01',
        received_qty: 100,
        unit_price: 1000,
        settled_amount: 60000,
        status: 'PARTIAL_RECEIVED',
      },
    });

    const balance = await getSubcontractorBalance(db, 'COMP-TEST', 'sub-01', '대한도금');

    expect(balance.subcontractor_id).toBe('sub-01');
    expect(balance.materials.length).toBe(2);
    expect(balance.total_material_qty).toBe(35); // 25 + 10
    expect(balance.unsettled_amount).toBe(40000); // 100,000 - 60,000
    expect(balance.pending_orders_count).toBe(1);
  });
});
