import { type StatementRawEntry, type TrialBalanceResult } from '@/lib/finance/statements';
import { type FiscalYearChecklist, type FiscalYearRange, type SuspenseWarning } from './types';
import { findSuspenseAccounts } from './trialBalance';

export interface EvaluateChecklistParams {
  entries: StatementRawEntry[];
  lockedMonths: Record<string, boolean>;
  range: FiscalYearRange;
  tb: TrialBalanceResult;
}

/**
 * 결산 전 점검표(미승인 전표, 미마감 월, 시산표 대차 일치, 가지급/가수금 잔액)를 평가합니다.
 */
export function evaluateYearCloseChecklist(
  params: EvaluateChecklistParams
): FiscalYearChecklist {
  const { entries, lockedMonths, range, tb } = params;

  // 1. 미승인 전표 점검 (기간 내 DRAFT/PENDING 등)
  const unapprovedEntryIds: string[] = [];
  for (const entry of entries) {
    if (entry.date < range.startDate || entry.date > range.endDate) continue;
    const st = entry.status ? String(entry.status).toUpperCase() : 'POSTED';
    if (st === 'DRAFT' || st === 'PENDING' || (st !== 'POSTED' && st !== 'APPROVED')) {
      if (entry.id) unapprovedEntryIds.push(entry.id);
    }
  }

  // 2. 12개월 월별 마감 여부 점검
  const unlockedMonths: string[] = [];
  for (const m of range.months) {
    if (lockedMonths[m] !== true) {
      unlockedMonths.push(m);
    }
  }

  // 3. 시산표 대차 균형 점검
  const diff = Math.abs(tb.totals.closingDebit - tb.totals.closingCredit);
  const isBalanced = tb.balanced && diff === 0;

  // 4. 가지급금 / 가수금 등 임시 계정 잔액 경고
  const suspenseWarnings: SuspenseWarning[] = findSuspenseAccounts(tb.rows);

  // 5. 진행 차단 요건 (Blockers) 판정
  const blockers: string[] = [];
  if (unapprovedEntryIds.length > 0) {
    blockers.push(`미승인 전표가 ${unapprovedEntryIds.length}건 존재합니다.`);
  }
  if (unlockedMonths.length > 0) {
    blockers.push(`마감되지 않은 월이 ${unlockedMonths.length}개 있습니다: ${unlockedMonths.join(', ')}`);
  }
  if (!isBalanced) {
    blockers.push(`시산표 대차가 일치하지 않습니다 (차액: ${diff}원).`);
  }

  const canStart = blockers.length === 0;

  return {
    unapproved_entries_count: unapprovedEntryIds.length,
    unapproved_entry_ids: unapprovedEntryIds,
    unlocked_months: unlockedMonths,
    is_trial_balance_balanced: isBalanced,
    trial_balance_diff: diff,
    suspense_warnings: suspenseWarnings,
    can_start: canStart,
    blockers,
  };
}
