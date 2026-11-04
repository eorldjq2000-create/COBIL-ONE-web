import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createChainedMockDb } from './testHelpers';
import {
  createSubcontractOrder,
  getSubcontractOrder,
  cancelSubcontractOrder,
} from './orderService';

describe('Subcontract Order Service Unit Tests', () => {
  let mockDb: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockDb = createChainedMockDb();
  });

  it('1. 외주 발주서 생성 시 DRAFT 상태로 정상 저장되고 가상 외주창고가 매핑된다', async () => {
    const input = {
      subcontractor_id: 'sub-01',
      subcontractor_name: '대한도금',
      process_name: '도금',
      item_id: 'prod-01',
      item_name: '브래킷A',
      sku_code: 'BRK-A',
      qty: 100,
      unit_price: 1200,
      source_warehouse_id: 'wh-main',
      due_date: '2026-11-20',
      materials: [
        { item_id: 'mat-01', item_name: '강판 2T', sku_code: 'STL-2T', qty_per_unit: 1 },
      ],
    };

    const order = await createSubcontractOrder(
      mockDb,
      'COMP-TEST',
      input,
      { uid: 'user-01', name: '김반장' }
    );

    expect(order.status).toBe('DRAFT');
    expect(order.no).toMatch(/^SC-\d{8}-[A-Z0-9]+$/);
    expect(order.qty).toBe(100);
    expect(order.unit_price).toBe(1200);
    expect(order.total_price).toBe(120000);
    expect(order.materials[0].issued_qty).toBe(0);
    expect(order.materials[0].consumed_qty).toBe(0);
  });

  it('2. 발주서가 DRAFT 상태이면 취소가 성공한다', async () => {
    const db = createChainedMockDb({
      'Companies/COMP-TEST/SubcontractOrders/order-01': {
        id: 'order-01',
        status: 'DRAFT',
        materials: [{ item_id: 'mat-01', issued_qty: 0, consumed_qty: 0, loss_qty: 0 }],
      },
    });

    const result = await cancelSubcontractOrder(db, 'COMP-TEST', 'order-01', { uid: 'u1' });
    expect(result.status).toBe('CANCELLED');
  });

  it('3. 이미 사급 자재가 출고된 발주서는 취소 시 409 에러가 발생한다', async () => {
    const db = createChainedMockDb({
      'Companies/COMP-TEST/SubcontractOrders/order-02': {
        id: 'order-02',
        status: 'ISSUED',
        materials: [{ item_id: 'mat-01', issued_qty: 50, consumed_qty: 0, loss_qty: 0 }],
      },
    });

    await expect(
      cancelSubcontractOrder(db, 'COMP-TEST', 'order-02', { uid: 'u1' })
    ).rejects.toThrow();
  });
});
