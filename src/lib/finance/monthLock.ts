import { toKstDateString } from '@/lib/kst';
import {
  AccountingMonthFormatError,
  StrictDateError,
  assertStrictKstDate,
} from './strictDate';

export { AccountingMonthFormatError, StrictDateError, assertStrictKstDate };

export interface AccountingLockData {
  locked: boolean;
  locked_at?: string;
  locked_by?: string;
  unlocked_at?: string;
  unlocked_by?: string;
  updated_at?: unknown;
}

export class AccountingMonthLockedError extends Error {
  readonly status = 409;
  readonly code = 'ACCOUNTING_MONTH_LOCKED';
  readonly month: string;

  constructor(month: string) {
    super(`${month}은 회계 마감된 달입니다`);
    this.name = 'AccountingMonthLockedError';
    this.month = month;
  }
}

export class AccountingYearClosedError extends Error {
  readonly status = 409;
  readonly code = 'ACCOUNTING_YEAR_CLOSED';
  readonly year: string;

  constructor(year: string | number) {
    const yr = String(year);
    super(`${yr}년은 회계 마감된 연도입니다`);
    this.name = 'AccountingYearClosedError';
    this.year = yr;
  }
}

/**
 * 날짜 문자열(YYYY-MM-DD, YYYY-MM 등)에서 YYYY-MM 월 문자열을 추출하고 형식을 검증합니다.
 */
export function extractYearMonth(dateOrMonth: string | Date): string {
  let target = dateOrMonth;
  if ((target as unknown) instanceof Date) {
    target = toKstDateString(target as Date);
  }
  if (!target || typeof target !== 'string') {
    throw new AccountingMonthFormatError('날짜 또는 월 정보가 필요합니다.');
  }
  const trimmed = target.trim();
  if (/^\d{4}-(?:0[1-9]|1[0-2])$/.test(trimmed)) {
    return trimmed;
  }
  assertStrictKstDate(trimmed);
  return trimmed.slice(0, 7);
}

export interface FirestoreReadable {
  collection(name: string): {
    doc(id: string): {
      collection(subName: string): {
        doc(subId: string): unknown;
      };
    };
  };
}

export interface TransactionReadable {
  get(docRef: unknown): Promise<{ exists: boolean; data: () => unknown } | unknown>;
}

/**
 * 지정된 회사의 대상 월이 마감되었는지 확인하고, 마감된 경우 AccountingMonthLockedError를 던집니다.
 * 트랜잭션 tx가 주어지면 tx.get을 사용하고, 없으면 docRef.get을 사용합니다.
 * 읽기 오류 발생 시 절대 fail-open하지 않고 그대로 throw합니다 (fail-closed).
 */
export async function assertMonthOpen(
  db: FirestoreReadable,
  company_code: string,
  dateOrMonth: string | Date,
  tx?: TransactionReadable
): Promise<void> {
  if (!company_code) {
    throw new AccountingMonthFormatError('회사 코드가 필요합니다.');
  }
  const month = extractYearMonth(dateOrMonth);

  const docRef = db
    .collection('Companies')
    .doc(company_code)
    .collection('AccountingLocks')
    .doc(month) as { get?: () => Promise<{ exists: boolean; data: () => unknown }> };

  let docSnap: { exists: boolean; data: () => unknown } | null = null;
  if (tx && typeof tx.get === 'function') {
    docSnap = (await tx.get(docRef)) as { exists: boolean; data: () => unknown };
  } else if (docRef && typeof docRef.get === 'function') {
    docSnap = await docRef.get();
  }

  if (docSnap && docSnap.exists) {
    const rawData = typeof docSnap.data === 'function' ? docSnap.data() : docSnap;
    const lockData = rawData as Partial<AccountingLockData> | undefined;
    if (lockData && lockData.locked === true) {
      throw new AccountingMonthLockedError(month);
    }
  }
}

/**
 * 지정된 회사의 대상 회계연도가 마감되었는지 확인하고, 마감된 경우 AccountingYearClosedError를 던집니다.
 */
export async function assertYearOpen(
  db: FirestoreReadable,
  company_code: string,
  year: string | number,
  tx?: TransactionReadable
): Promise<void> {
  if (!company_code) {
    throw new AccountingMonthFormatError('회사 코드가 필요합니다.');
  }
  const yearStr = String(year).trim();
  if (!/^\d{4}$/.test(yearStr)) {
    throw new AccountingMonthFormatError('유효한 회계연도(YYYY)가 필요합니다.');
  }

  const docRef = db
    .collection('Companies')
    .doc(company_code)
    .collection('FiscalYears')
    .doc(yearStr) as { get?: () => Promise<{ exists: boolean; data: () => unknown }> };

  let docSnap: { exists: boolean; data: () => unknown } | null = null;
  if (tx && typeof tx.get === 'function') {
    docSnap = (await tx.get(docRef)) as { exists: boolean; data: () => unknown };
  } else if (docRef && typeof docRef.get === 'function') {
    docSnap = await docRef.get();
  }

  if (docSnap && docSnap.exists) {
    const rawData = typeof docSnap.data === 'function' ? docSnap.data() : docSnap;
    const yearData = rawData as { status?: string } | undefined;
    if (yearData && yearData.status === 'CLOSED') {
      throw new AccountingYearClosedError(yearStr);
    }
  }
}
