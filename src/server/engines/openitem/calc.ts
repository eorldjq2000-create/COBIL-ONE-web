import { convertToKrw } from '@/server/finance/money';
import type { RoundingMode } from '@/server/finance/tax';
import { HttpError } from '@/server/http/errors';

export const MAX_KRW = BigInt('9223372036854775807');
const ZERO = BigInt(0);
const SCALE = BigInt(10000);

export function reject(code: string, message: string): never {
  throw new HttpError(409, code, message);
}

export function abs(value: bigint): bigint {
  return value < ZERO ? -value : value;
}

export function positiveKrw(value: string): bigint {
  if (!/^\d{1,19}$/.test(value)) reject('INVALID_AMOUNT', '금액 형식이 올바르지 않습니다');
  const amount = BigInt(value);
  if (amount <= ZERO || amount > MAX_KRW) reject('INVALID_AMOUNT', '금액 범위를 벗어났습니다');
  return amount;
}

export function decimalUnits(value: string): bigint {
  if (!/^\d{1,16}(\.\d{1,4})?$/.test(value)) reject('INVALID_DECIMAL', '외화 금액 형식이 올바르지 않습니다');
  const [integer, fraction = ''] = value.split('.');
  const units = BigInt(integer + fraction.padEnd(4, '0'));
  if (units <= ZERO) reject('INVALID_DECIMAL', '외화 금액은 양수여야 합니다');
  return units;
}

export function formatDecimal(units: bigint): string {
  const value = abs(units);
  return `${units < ZERO ? '-' : ''}${value / SCALE}.${String(value % SCALE).padStart(4, '0')}`;
}

export function remainingAmount(original: bigint, allocated: bigint): bigint {
  // src/services/finance/ledgerAllocation.ts:117-123, 잔여액 초과 반제 거부.
  if (abs(original) > MAX_KRW || allocated < ZERO || allocated > abs(original)) {
    reject('OVER_ALLOCATION', '반제 금액이 잔여 미반제 금액을 초과합니다');
  }
  return abs(original) - allocated;
}

export function sumBalance(amounts: readonly bigint[]): bigint {
  // src/lib/finance/supplierLedger.ts:148-150, 부호를 유지한 원장 잔액.
  return amounts.reduce((sum, value) => sum + value, ZERO);
}

export function snapshotKrw(amount: string, rate: string, rounding: RoundingMode): bigint {
  try {
    return convertToKrw(amount, rate, rounding);
  } catch {
    reject('FX_AMOUNT_MISMATCH', '외화 환산 금액의 형식 또는 범위가 올바르지 않습니다');
  }
}

export function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function agingBucket(asOf: string, dueDate: string): '0_30' | '31_60' | '61_90' | 'OVER_90' {
  if (!isDate(asOf) || !isDate(dueDate)) reject('INVALID_DATE', '유효한 회계일이 필요합니다');
  // src/lib/finance/agingBuckets.ts:29-58. CURRENT와 1_30은 계약의 0_30으로 합친다.
  const days = Math.round((Date.parse(`${asOf}T00:00:00Z`) - Date.parse(`${dueDate}T00:00:00Z`)) / 86400000);
  if (days <= 30) return '0_30';
  if (days <= 60) return '31_60';
  if (days <= 90) return '61_90';
  return 'OVER_90';
}

export interface MoneyLine {
  base_debit_amount: string;
  base_credit_amount: string;
  transaction_currency: string;
  transaction_amount: string | null;
  exchange_rate: string | null;
  exchange_rate_source: string | null;
  exchange_rate_date: string | null;
}

export function calculateItem(line: MoneyLine, rounding: RoundingMode) {
  const debit = line.base_debit_amount;
  const credit = line.base_credit_amount;
  if (!/^\d+$/.test(debit) || !/^\d+$/.test(credit) || (BigInt(debit) === ZERO) === (BigInt(credit) === ZERO)) {
    reject('INVALID_JOURNAL', '차변 또는 대변 하나에 양의 금액이 필요합니다');
  }
  const amount = positiveKrw(BigInt(debit) > ZERO ? debit : credit);
  const krw = BigInt(debit) > ZERO ? amount : -amount;
  const currency = line.transaction_currency;
  if (!/^[A-Z]{3}$/.test(currency)) reject('INVALID_CURRENCY', '통화코드가 올바르지 않습니다');
  if (currency === 'KRW') {
    if (line.transaction_amount !== null && decimalUnits(line.transaction_amount.replace(/^-/, '')) !== amount * SCALE) {
      reject('KRW_MISMATCH', '원화 거래금액과 분개금액이 일치하지 않습니다');
    }
    return { krw, foreign: null, rate: null, source: null, rateDate: null };
  }
  const { transaction_amount: foreign, exchange_rate: rate, exchange_rate_source: source,
    exchange_rate_date: rateDate } = line;
  if (!foreign || !rate || !/^\d{1,10}(\.\d{1,10})?$/.test(rate) || !source?.trim() || !rateDate || !isDate(rateDate)) {
    reject('FX_SNAPSHOT_REQUIRED', '유효한 외화 금액과 환율 스냅숏이 필요합니다');
  }
  const normalized = formatDecimal(decimalUnits(foreign.replace(/^-/, '')));
  if (!/[1-9]/.test(rate) || snapshotKrw(normalized, rate, rounding) !== amount) {
    reject('FX_AMOUNT_MISMATCH', '환율 스냅숏 환산액과 분개금액이 일치하지 않습니다');
  }
  return { krw, foreign: normalized, rate, source, rateDate };
}
