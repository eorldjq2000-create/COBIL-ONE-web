import type { SubcontractOrder, SubcontractMaterial } from './types';

export class SubcontractInvariantError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 400, code = 'INVARIANT_VIOLATION') {
    super(message);
    this.name = 'SubcontractInvariantError';
    this.status = status;
    this.code = code;
  }
}

/**
 * Invariant: 입고 누계 + 금회 입고 <= 발주 수량 (초과 시 409)
 */
export function assertReceiptNotExceedingOrder(
  order: Pick<SubcontractOrder, 'qty' | 'received_qty' | 'defect_qty'>,
  incomingGoodQty: number,
  incomingDefectQty = 0
): void {
  if (incomingGoodQty < 0 || incomingDefectQty < 0) {
    throw new SubcontractInvariantError('입고 수량은 음수일 수 없습니다.', 400, 'NEGATIVE_QTY');
  }
  if (incomingGoodQty === 0 && incomingDefectQty === 0) {
    throw new SubcontractInvariantError('입고 수량은 1 이상이어야 합니다.', 400, 'ZERO_QTY');
  }
  const currentTotal = (order.received_qty || 0) + (order.defect_qty || 0);
  const nextTotal = currentTotal + incomingGoodQty + incomingDefectQty;
  if (nextTotal > order.qty) {
    throw new SubcontractInvariantError(
      `발주 수량(${order.qty})을 넘을 수 없습니다. (현재 입고: ${currentTotal}, 요청: ${incomingGoodQty + incomingDefectQty})`,
      409,
      'RECEIPT_EXCEEDS_ORDER'
    );
  }
}

/**
 * Invariant: 취소는 출고 전만 가능 (status === 'DRAFT')
 */
export function assertCanCancelOrder(order: Pick<SubcontractOrder, 'status' | 'materials'>): void {
  if (order.status !== 'DRAFT') {
    throw new SubcontractInvariantError(
      '이미 자재가 출고되었거나 진행 중인 외주 발주는 취소할 수 없습니다.',
      409,
      'CANNOT_CANCEL_ISSUED'
    );
  }
  const hasIssued = order.materials.some((m) => (m.issued_qty || 0) > 0);
  if (hasIssued) {
    throw new SubcontractInvariantError(
      '사급 자재가 이미 출고된 발주는 취소할 수 없습니다.',
      409,
      'CANNOT_CANCEL_ISSUED'
    );
  }
}

/**
 * Invariant: 사급 자재 균형
 * issued_qty = consumed_qty + loss_qty + remaining_at_subcontractor
 */
export function checkMaterialBalance(
  mat: SubcontractMaterial,
  subcontractorStock: number
): { isBalanced: boolean; discrepancy: number } {
  const calculated = (mat.consumed_qty || 0) + (mat.loss_qty || 0) + subcontractorStock;
  const discrepancy = (mat.issued_qty || 0) - calculated;
  return {
    isBalanced: discrepancy === 0,
    discrepancy,
  };
}

/**
 * Invariant: 외주 정산액 계산 = 입고 수량 * 가공단가 (원 단위 절사, Math.floor)
 */
export function calculateSettlementAmount(receivedQty: number, unitPrice: number): number {
  if (receivedQty <= 0 || unitPrice <= 0) return 0;
  return Math.floor(receivedQty * unitPrice);
}
