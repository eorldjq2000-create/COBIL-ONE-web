import { TaxInvoiceItem, PartySnapshot } from './schema';
import { MAX_QUANTITY, MAX_UNIT_PRICE, vatOf } from '@/lib/sales/orderAmounts';

export interface ProviderInvoiceItem {
  serialNum: number;
  itemName: string;
  spec: string;
  qty: string;
  unitCost: string;
  supplyCost: string;
  tax: string;
}

export interface ProviderInvoice {
  writeDate: string; // YYYYMMDD
  chargeDirection: 'SELL' | 'BUY';
  issueType: '정발행' | '역발행' | '위수탁';
  taxType: '과세' | '영세율';
  supplyCostTotal: string;
  taxTotal: string;
  totalAmount: string;
  invoicerCorpNum: string;
  invoicerCorpName: string;
  invoicerCEOName: string;
  invoicerAddr: string;
  invoicerEmail?: string;
  invoiceeCorpNum: string;
  invoiceeCorpName: string;
  invoiceeCEOName: string;
  invoiceeAddr: string;
  invoiceeEmail?: string;
  itemList: ProviderInvoiceItem[];
  modifyCode?: number;
  orgConfirmNum?: string;
}

export interface ToProviderInvoiceDocInput {
  write_date?: string;
  date?: string;
  items?: TaxInvoiceItem[];
  supply_amount?: number;
  tax_amount?: number;
  issue_type?: string;
  modify_code?: number;
  tax_type?: 'TAX' | 'ZERO_TAX' | 'TAX_FREE';
  org_nts_confirm_no?: string;
}

export type ToProviderInvoiceResult =
  | { ok: true; invoice: ProviderInvoice }
  | { ok: false; code: string; field?: string; message: string };

function isStrictInteger(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val) && Number.isInteger(val);
}

function isValidYmd(y: number, m: number, d: number): boolean {
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const isLeap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const daysInMonth = [31, isLeap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return d <= daysInMonth[m - 1];
}

/**
 * 팝빌(공급자) 전송 형식 변환 및 D27 금액 검증 순수 함수
 */
export function toProviderInvoice(
  doc: ToProviderInvoiceDocInput,
  supplier: PartySnapshot,
  buyer: PartySnapshot
): ToProviderInvoiceResult {
  const isModify = doc.issue_type === 'MODIFY' || (typeof doc.modify_code === 'number' && doc.modify_code >= 1 && doc.modify_code <= 6);
  if (doc.tax_type === 'TAX_FREE') {
    return { ok: false, code: 'TAX_TYPE_NOT_SUPPORTED', field: 'tax_type', message: '면세는 이번 범위에서 지원하지 않습니다.' };
  }
  const isZeroTax = doc.tax_type === 'ZERO_TAX' && doc.modify_code === 5;
  if (doc.tax_type === 'ZERO_TAX' && !isZeroTax) {
    return { ok: false, code: 'TAX_TYPE_NOT_SUPPORTED', field: 'tax_type', message: '영세율은 수정사유 5에서만 지원합니다.' };
  }

  const items = doc.items;
  if (!items || !Array.isArray(items) || items.length === 0) {
    return { ok: false, code: 'ITEM_COUNT_ZERO', field: 'items', message: '품목이 0줄입니다.' };
  }
  if (items.length >= 100) {
    return { ok: false, code: 'ITEM_COUNT_EXCEEDED', field: 'items', message: '품목은 99줄 이하만 가능합니다.' };
  }

  let totalSupply = 0;
  let totalTax = 0;
  const providerItems: ProviderInvoiceItem[] = [];

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (!isStrictInteger(it.qty) || !isStrictInteger(it.unit_price) || !isStrictInteger(it.supply)) {
      return { ok: false, code: 'INVALID_NUMBER_FORMAT', field: `items[${i}]`, message: '수량, 단가, 공급가액은 유한 정수여야 합니다.' };
    }
    if (!isModify && (it.qty <= 0 || it.unit_price <= 0 || it.supply <= 0)) {
      return { ok: false, code: 'AMOUNT_NON_POSITIVE', field: `items[${i}]`, message: '수량, 단가, 공급가액은 0보다 커야 합니다.' };
    }
    if (it.qty === 0 || it.unit_price === 0 || it.supply === 0) {
      return { ok: false, code: 'AMOUNT_ZERO', field: `items[${i}]`, message: '수량, 단가, 공급가액은 0일 수 없습니다.' };
    }
    if (Math.abs(it.qty) > MAX_QUANTITY) {
      return { ok: false, code: 'QUANTITY_OVERFLOW', field: `items[${i}].qty`, message: '수량 상한을 초과했습니다.' };
    }
    if (Math.abs(it.unit_price) > MAX_UNIT_PRICE) {
      return { ok: false, code: 'UNIT_PRICE_OVERFLOW', field: `items[${i}].unit_price`, message: '단가 상한을 초과했습니다.' };
    }
    if (it.qty * it.unit_price !== it.supply) {
      return { ok: false, code: 'LINE_AMOUNT_MISMATCH', field: `items[${i}]`, message: '수량 × 단가와 공급가액이 일치하지 않습니다.' };
    }

    const lineTax = isZeroTax ? 0 : (it.supply >= 0 ? vatOf(it.supply) : -vatOf(Math.abs(it.supply)));
    if (typeof it.tax === 'number' && it.tax !== lineTax) {
      return { ok: false, code: 'LINE_TAX_MISMATCH', field: `items[${i}].tax`, message: '줄 세액 계산(내림)이 일치하지 않습니다.' };
    }

    totalSupply += it.supply;
    totalTax += lineTax;
    if (!Number.isSafeInteger(totalSupply) || !Number.isSafeInteger(totalTax)) {
      return { ok: false, code: 'AMOUNT_OVERFLOW', message: '합계 금액이 안전 정수 범위를 초과했습니다.' };
    }

    providerItems.push({
      serialNum: i + 1,
      itemName: it.name,
      spec: it.spec || '',
      qty: String(it.qty),
      unitCost: String(it.unit_price),
      supplyCost: String(it.supply),
      tax: String(lineTax),
    });
  }

  if (typeof doc.supply_amount === 'number' && doc.supply_amount !== totalSupply) {
    return { ok: false, code: 'TOTAL_AMOUNT_MISMATCH', field: 'supply_amount', message: '문서 공급가액과 품목 공급가액 합계가 일치하지 않습니다.' };
  }
  if (typeof doc.tax_amount === 'number' && doc.tax_amount !== totalTax) {
    return { ok: false, code: 'TOTAL_TAX_MISMATCH', field: 'tax_amount', message: '문서 세액과 품목 세액 합계가 일치하지 않습니다.' };
  }

  const grandTotal = totalSupply + totalTax;
  if (!Number.isSafeInteger(grandTotal)) {
    return { ok: false, code: 'AMOUNT_OVERFLOW', message: '총금액이 안전 정수 범위를 초과했습니다.' };
  }

  const rawDate = doc.write_date || doc.date || '';
  const cleanDate = rawDate.replace(/-/g, '');
  if (!/^\d{8}$/.test(cleanDate)) {
    return { ok: false, code: 'INVALID_DATE', field: 'write_date', message: '작성일자가 올바르지 않습니다.' };
  }
  const y = Number(cleanDate.slice(0, 4));
  const m = Number(cleanDate.slice(4, 6));
  const d = Number(cleanDate.slice(6, 8));
  if (!isValidYmd(y, m, d)) {
    return { ok: false, code: 'INVALID_DATE', field: 'write_date', message: '실재하지 않는 작성일자입니다.' };
  }

  return {
    ok: true,
    invoice: {
      writeDate: cleanDate,
      chargeDirection: doc.issue_type === 'REVERSE' ? 'BUY' : 'SELL',
      issueType: doc.issue_type === 'REVERSE' ? '역발행' : '정발행',
      taxType: isZeroTax ? '영세율' : '과세',
      supplyCostTotal: String(totalSupply),
      taxTotal: String(totalTax),
      totalAmount: String(grandTotal),
      invoicerCorpNum: supplier.corp_num,
      invoicerCorpName: supplier.corp_name,
      invoicerCEOName: supplier.ceo_name,
      invoicerAddr: supplier.addr,
      invoicerEmail: supplier.email,
      invoiceeCorpNum: buyer.corp_num,
      invoiceeCorpName: buyer.corp_name,
      invoiceeCEOName: buyer.ceo_name,
      invoiceeAddr: buyer.addr,
      invoiceeEmail: buyer.email,
      itemList: providerItems,
      modifyCode: doc.modify_code,
      orgConfirmNum: doc.org_nts_confirm_no,
    },
  };
}
