import { toKstDateString } from '@/lib/kst';
import { vatOf } from '@/lib/sales/orderAmounts';

export type AmendedTaxInvoiceReason = 'RETURN' | 'CONTRACT_CANCEL' | 'PRICE_CHANGE';

export interface ComputeAmendedTaxInvoiceInput {
  reason: AmendedTaxInvoiceReason | string;
  originalWriteDate: string;
  eventDate: string;
  supplyDelta: number;
  taxTypeChanged?: boolean;
  todayKst?: string;
}

export interface AmendedTaxInvoiceCalculation {
  ok: true;
  reason: AmendedTaxInvoiceReason;
  writeDate: string;
  remark: string;
  supplyAmount: number;
  taxAmount: number;
  totalAmount: number;
  taxTypeChanged: boolean;
}

export interface AmendedTaxInvoiceErrorDetail {
  code:
    | 'INVALID_DATE'
    | 'EVENT_DATE_BEFORE_ORIGINAL'
    | 'FUTURE_DATE'
    | 'ZERO_AMOUNT'
    | 'INVALID_REASON';
  message: string;
}

export interface AmendedTaxInvoiceFailure {
  ok: false;
  code: AmendedTaxInvoiceErrorDetail['code'];
  message: string;
  error: AmendedTaxInvoiceErrorDetail;
}

export type AmendedTaxInvoiceResult = AmendedTaxInvoiceCalculation | AmendedTaxInvoiceFailure;

export function normalizeAmendedReason(raw: string): AmendedTaxInvoiceReason | null {
  const trimmed = (raw || '').trim().toUpperCase();
  if (['RETURN', '환입', '1호', 'RETURN_OF_GOODS', 'SALES_RETURN'].includes(trimmed)) {
    return 'RETURN';
  }
  if (
    [
      'CONTRACT_CANCEL',
      'CONTRACT_CANCELLED',
      '계약해제',
      '2호',
      'CONTRACT_TERMINATION',
      'CANCELLATION',
    ].includes(trimmed)
  ) {
    return 'CONTRACT_CANCEL';
  }
  if (
    [
      'PRICE_CHANGE',
      '공급가액증감',
      '공급가액 증감',
      '3호',
      'AMOUNT_CHANGE',
      'PRICE_DELTA',
    ].includes(trimmed)
  ) {
    return 'PRICE_CHANGE';
  }
  return null;
}

function isValidDateStr(dateStr: string): boolean {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [yStr, mStr, dStr] = dateStr.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export function computeAmendedTaxInvoice(
  input: ComputeAmendedTaxInvoiceInput
): AmendedTaxInvoiceResult {
  const { originalWriteDate, eventDate, supplyDelta, taxTypeChanged = false } = input;
  const today = input.todayKst || toKstDateString();

  const reason = normalizeAmendedReason(String(input.reason || ''));
  if (!reason) {
    const error: AmendedTaxInvoiceErrorDetail = {
      code: 'INVALID_REASON',
      message: '수정 사유가 올바르지 않습니다 (1호 환입, 2호 계약해제, 3호 공급가액 증감).',
    };
    return { ok: false, code: error.code, message: error.message, error };
  }

  if (!isValidDateStr(originalWriteDate) || !isValidDateStr(eventDate)) {
    const error: AmendedTaxInvoiceErrorDetail = {
      code: 'INVALID_DATE',
      message: '날짜 형식이 올바르지 않거나 유효하지 않은 날짜입니다 (YYYY-MM-DD).',
    };
    return { ok: false, code: error.code, message: error.message, error };
  }

  if (eventDate < originalWriteDate) {
    const error: AmendedTaxInvoiceErrorDetail = {
      code: 'EVENT_DATE_BEFORE_ORIGINAL',
      message: '사유 발생일은 당초 작성일보다 이전일 수 없습니다.',
    };
    return { ok: false, code: error.code, message: error.message, error };
  }

  if (eventDate > today) {
    const error: AmendedTaxInvoiceErrorDetail = {
      code: 'FUTURE_DATE',
      message: '사유 발생일은 미래 날짜일 수 없습니다.',
    };
    return { ok: false, code: error.code, message: error.message, error };
  }

  if (!Number.isFinite(supplyDelta) || supplyDelta === 0) {
    const error: AmendedTaxInvoiceErrorDetail = {
      code: 'ZERO_AMOUNT',
      message: '공급가액 변동분은 0원일 수 없습니다.',
    };
    return { ok: false, code: error.code, message: error.message, error };
  }

  let writeDate = '';
  let remark = '';
  let supplyAmount = 0;

  if (taxTypeChanged) {
    writeDate = originalWriteDate;
    remark = eventDate;
  } else {
    writeDate = eventDate;
    remark = reason === 'PRICE_CHANGE' ? '' : originalWriteDate;
  }

  if (reason === 'RETURN' || reason === 'CONTRACT_CANCEL') {
    supplyAmount = -Math.abs(Math.floor(supplyDelta));
  } else {
    const rounded = Math.floor(Math.abs(supplyDelta));
    supplyAmount = supplyDelta < 0 ? -rounded : rounded;
  }

  const absSupply = Math.abs(supplyAmount);
  const vat = vatOf(absSupply);
  const taxAmount = supplyAmount < 0 ? -vat : vat;
  const totalAmount = supplyAmount + taxAmount;

  return {
    ok: true,
    reason,
    writeDate,
    remark,
    supplyAmount,
    taxAmount,
    totalAmount,
    taxTypeChanged,
  };
}
