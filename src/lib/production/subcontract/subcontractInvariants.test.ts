import { describe, it, expect } from 'vitest';
import {
  assertReceiptNotExceedingOrder,
  assertCanCancelOrder,
  checkMaterialBalance,
  calculateSettlementAmount,
  SubcontractInvariantError,
} from './subcontractInvariants';
import type { SubcontractOrder, SubcontractMaterial } from './types';

describe('SUB-1 & SUB-2 Subcontract Invariants Unit Tests', () => {
  it('1. 입고 누계 + 금회 입고량이 발주 수량을 초과하면 409 에러를 던진다', () => {
    const order: Pick<SubcontractOrder, 'qty' | 'received_qty' | 'defect_qty'> = {
      qty: 100,
      received_qty: 90,
      defect_qty: 5,
    };

    // 5개 남음 (90+5 = 95). 6개 입고 시도 -> 초과
    expect(() => assertReceiptNotExceedingOrder(order, 6, 0)).toThrow(SubcontractInvariantError);
    try {
      assertReceiptNotExceedingOrder(order, 6, 0);
    } catch (err: any) {
      expect(err.status).toBe(409);
      expect(err.code).toBe('RECEIPT_EXCEEDS_ORDER');
    }

    // 5개 입고 시도 -> 정상 통과
    expect(() => assertReceiptNotExceedingOrder(order, 4, 1)).not.toThrow();
  });

  it('2. 음수 또는 0 입고 수량은 400 에러를 던진다', () => {
    const order = { qty: 100, received_qty: 0, defect_qty: 0 };
    expect(() => assertReceiptNotExceedingOrder(order, -1, 0)).toThrow(SubcontractInvariantError);
    expect(() => assertReceiptNotExceedingOrder(order, 0, 0)).toThrow(SubcontractInvariantError);
  });

  it('3. 취소는 DRAFT 상태이고 출고량이 0일 때만 허용되며, 이미 출고된 경우 409 에러를 던진다', () => {
    const draftOrder: Pick<SubcontractOrder, 'status' | 'materials'> = {
      status: 'DRAFT',
      materials: [
        { item_id: 'm1', item_name: '강판', sku_code: 'STL-01', qty_per_unit: 1, issued_qty: 0, consumed_qty: 0, loss_qty: 0 },
      ],
    };
    expect(() => assertCanCancelOrder(draftOrder)).not.toThrow();

    const issuedOrder: Pick<SubcontractOrder, 'status' | 'materials'> = {
      status: 'ISSUED',
      materials: [
        { item_id: 'm1', item_name: '강판', sku_code: 'STL-01', qty_per_unit: 1, issued_qty: 50, consumed_qty: 0, loss_qty: 0 },
      ],
    };
    expect(() => assertCanCancelOrder(issuedOrder)).toThrow(SubcontractInvariantError);
  });

  it('4. 사급 자재 균형식: issued = consumed + loss + subcontractorStock 검증', () => {
    const mat: SubcontractMaterial = {
      item_id: 'm1',
      item_name: '강판 2T',
      sku_code: 'MAT-2T',
      qty_per_unit: 1,
      issued_qty: 100,
      consumed_qty: 90,
      loss_qty: 2,
    };
    // 외주처에 8개 남아있으면: 90 + 2 + 8 = 100 -> 균형 일치
    const balanceResult = checkMaterialBalance(mat, 8);
    expect(balanceResult.isBalanced).toBe(true);
    expect(balanceResult.discrepancy).toBe(0);

    // 외주처에 5개만 남아있으면: 90 + 2 + 5 = 97 -> 불일치 (3개 차이)
    const unbalanced = checkMaterialBalance(mat, 5);
    expect(unbalanced.isBalanced).toBe(false);
    expect(unbalanced.discrepancy).toBe(3);
  });

  it('5. 외주 정산 계산: 원 단위 절사(Math.floor) 및 정수 반환 검증', () => {
    // 95개 * 1,200.75 원 = 114,071.25 원 -> 114,071 원
    const amt = calculateSettlementAmount(95, 1200.75);
    expect(amt).toBe(114071);

    // 95개 * 1,200 원 = 114,000 원
    expect(calculateSettlementAmount(95, 1200)).toBe(114000);

    // 0개 입고 -> 0원
    expect(calculateSettlementAmount(0, 1200)).toBe(0);
  });
});
