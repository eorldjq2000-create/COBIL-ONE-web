export class QcHoldInsufficientError extends Error {
  readonly status = 409;
  readonly statusCode = 409;
  readonly code = 'QC_HOLD_INSUFFICIENT';
  readonly holdQty: number;
  readonly available: number;
  readonly requestedQty: number;
  readonly publicMessage: string;

  constructor(message: string, holdQty = 0, available = 0, requestedQty = 0, publicMessage?: string) {
    super(message);
    this.name = 'QcHoldInsufficientError';
    this.holdQty = holdQty;
    this.available = available;
    this.requestedQty = requestedQty;
    this.publicMessage =
      publicMessage ??
      `검사 보류 ${holdQty}개를 제외한 가용 수량 ${available}개보다 많이 요청했습니다.`;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function availableOf(
  item: { quantity?: number | null; qc_hold_qty?: number | null; [key: string]: unknown } | null | undefined
): number {
  const qty = Number(item?.quantity) || 0;
  const hold = Number(item?.qc_hold_qty) || 0;
  return qty - hold;
}

export function assertAvailable(
  item: { quantity?: number | null; qc_hold_qty?: number | null; [key: string]: unknown } | null | undefined,
  qty: number,
  label?: string
): void {
  const available = availableOf(item);
  const holdQty = Number(item?.qc_hold_qty) || 0;
  if (available < qty) {
    const prefix = label ? `[${label}] ` : '';
    const message = `${prefix}재고가 부족합니다. (검사 보류 ${holdQty}개 제외 가용 ${available}개, 요청: ${qty}개)`;
    const publicMessage = `검사 보류 ${holdQty}개를 제외한 가용 수량 ${available}개보다 많이 요청했습니다.`;
    throw new QcHoldInsufficientError(message, holdQty, available, qty, publicMessage);
  }
}
