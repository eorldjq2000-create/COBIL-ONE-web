import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/moduleEntitlement', () => ({
  checkModuleEntitlement: vi.fn().mockResolvedValue({ allowed: false }),
}));

import { createChainedMockDb } from './testHelpers';
import { settleSubcontractOrder } from './settleService';

describe('Subcontract Settle Service Unit Tests (SUB-2)', () => {
  it('1. 외주 정산 시 입고 수량 * 단가(원 단위 절사)로 매입채무 및 전표가 자동 생성되고 상태가 SETTLED 로 변경된다', async () => {
    const db = createChainedMockDb({
      'Companies/COMP-TEST/SubcontractOrders/order-01': {
        id: 'order-01',
        no: 'SC-20261104-001',
        subcontractor_id: 'sub-01',
        subcontractor_name: '대한도금',
        item_id: 'prod-01',
        item_name: '브래킷A',
        qty: 100,
        received_qty: 95,
        unit_price: 1200,
        status: 'PARTIAL_RECEIVED',
        materials: [],
      },
    });

    const result = await settleSubcontractOrder(
      db,
      'COMP-TEST',
      { order_id: 'order-01' },
      { uid: 'u1' }
    );

    // 95 * 1,200 = 114,000 원
    expect(result.status).toBe('SETTLED');
    expect(result.settled_amount).toBe(114000);
    expect(result.payable_id).toBe('PAY_SC_order-01');
    expect(result.journal_id).toBeDefined();

    // 1) 매입채무 검증
    const payable = db.store.get('Companies/COMP-TEST/supplierPayables/PAY_SC_order-01');
    expect(payable).toBeDefined();
    expect(payable.amount).toBe(114000);
    expect(payable.account_code).toBe('251');
    expect(payable.supplier_id).toBe('sub-01');

    // 2) 발주서 정산 상태 검증
    const updatedOrder = db.store.get('Companies/COMP-TEST/SubcontractOrders/order-01');
    expect(updatedOrder.status).toBe('SETTLED');
    expect(updatedOrder.settled_amount).toBe(114000);
  });

  it('2. 이미 정산 완료된 발주서는 409 에러를 반환한다', async () => {
    const db = createChainedMockDb({
      'Companies/COMP-TEST/SubcontractOrders/order-01': {
        id: 'order-01',
        no: 'SC-20261104-001',
        subcontractor_id: 'sub-01',
        received_qty: 95,
        unit_price: 1200,
        status: 'SETTLED',
        materials: [],
      },
    });

    await expect(
      settleSubcontractOrder(db, 'COMP-TEST', { order_id: 'order-01' }, { uid: 'u1' })
    ).rejects.toThrow();
  });

  it('3. 멱등키(Idempotency-Key)가 주어지면 두 번째 호출 시 중복 전표 없이 캐시된 결과를 재반환한다', async () => {
    const db = createChainedMockDb({
      'Companies/COMP-TEST/SubcontractOrders/order-01': {
        id: 'order-01',
        no: 'SC-20261104-001',
        subcontractor_id: 'sub-01',
        subcontractor_name: '대한도금',
        item_id: 'prod-01',
        item_name: '브래킷A',
        qty: 100,
        received_qty: 95,
        unit_price: 1200,
        status: 'PARTIAL_RECEIVED',
        materials: [],
      },
    });

    const idemKey = 'IDEM-SETTLE-001';
    const firstCall = await settleSubcontractOrder(
      db,
      'COMP-TEST',
      { order_id: 'order-01', idempotency_key: idemKey },
      { uid: 'u1' }
    );
    expect(firstCall.replayed).toBeFalsy();

    // 두 번째 호출
    const secondCall = await settleSubcontractOrder(
      db,
      'COMP-TEST',
      { order_id: 'order-01', idempotency_key: idemKey },
      { uid: 'u1' }
    );
    expect(secondCall.replayed).toBe(true);
    expect(secondCall.settled_amount).toBe(firstCall.settled_amount);
  });
});
