import {
  buildTrialBalance,
  type StatementRawEntry,
  type TrialBalanceResult,
  type TrialBalanceRow,
} from '@/lib/finance/statements';
import { type FiscalYearRange, type SuspenseWarning } from './types';

/**
 * 회계연도 전체 기간에 대한 합계잔액시산표를 계산합니다.
 */
export function getFiscalYearTrialBalance(
  entries: StatementRawEntry[],
  range: FiscalYearRange
): TrialBalanceResult {
  return buildTrialBalance(entries, range.startDate, range.endDate);
}

/**
 * 가지급금(120 등) 또는 가수금(254 등)과 같은 정리 대상 임시 계정의 잔액을 점검합니다.
 */
export function findSuspenseAccounts(rows: TrialBalanceRow[]): SuspenseWarning[] {
  const warnings: SuspenseWarning[] = [];

  for (const row of rows) {
    const isSuspense =
      row.code === '120' ||
      row.code === '254' ||
      row.name.includes('가지급') ||
      row.name.includes('가수금');

    if (isSuspense && row.closingBalance !== 0) {
      warnings.push({
        account_code: row.code,
        account_name: row.name,
        balance: row.closingBalance,
      });
    }
  }

  return warnings;
}
