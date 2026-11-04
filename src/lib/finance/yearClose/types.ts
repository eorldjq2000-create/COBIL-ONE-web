import { type JournalEntry, type JournalLine } from '@/validators/journalEntry.schema';
import { type TrialBalanceResult, type TrialBalanceRow } from '@/lib/finance/statements';

export type FiscalYearStatus = 'OPEN' | 'CLOSING' | 'CLOSED';

export interface SuspenseWarning {
  account_code: string;
  account_name: string;
  balance: number;
}

export interface FiscalYearChecklist {
  unapproved_entries_count: number;
  unapproved_entry_ids: string[];
  unlocked_months: string[];
  is_trial_balance_balanced: boolean;
  trial_balance_diff: number;
  suspense_warnings: SuspenseWarning[];
  can_start: boolean;
  blockers: string[];
}

export interface ReopenHistoryItem {
  at: string;
  by: string;
  reason: string;
}

export interface FiscalYearDoc {
  status: FiscalYearStatus;
  checklist?: FiscalYearChecklist | null;
  closing_entry_ids?: string[];
  carryforward_entry_id?: string | null;
  closed_at?: string | null;
  closed_by?: string | null;
  reopen_history?: ReopenHistoryItem[];
  created_at?: unknown;
  updated_at?: unknown;
}

export interface FiscalYearRange {
  year: number;
  startMonth: number;
  startDate: string;
  endDate: string;
  months: string[];
  nextYearStartDate: string;
}

export interface YearClosePreview {
  year: number;
  netIncome: number;
  netIncomeType: 'PROFIT' | 'LOSS' | 'ZERO';
  revenues: Array<{ code: string; name: string; amount: number }>;
  expenses: Array<{ code: string; name: string; amount: number }>;
  carryforwardBalances: Array<{ code: string; name: string; category: string; amount: number; side: 'debit' | 'credit' }>;
  closingEntryLines: JournalLine[];
  carryforwardEntryLines: JournalLine[];
}

export class ChecklistFailedError extends Error {
  readonly status = 409;
  readonly code = 'CHECKLIST_FAILED';
  readonly blockers: string[];
  constructor(blockers: string[] = ['결산 전 점검 항목이 완료되지 않았습니다.']) {
    super(blockers.join(' / '));
    this.name = 'ChecklistFailedError';
    this.blockers = blockers;
  }
}

export class FiscalYearClosedError extends Error {
  readonly status = 409;
  readonly code = 'ALREADY_CLOSED';
  constructor(message = '이미 마감된 회계연도입니다.') {
    super(message);
    this.name = 'FiscalYearClosedError';
  }
}

export class FiscalYearUnbalancedError extends Error {
  readonly status = 409;
  readonly code = 'UNBALANCED';
  readonly diff: number;
  constructor(diff: number, message = `차대 불일치가 발생하여 결산을 진행할 수 없습니다. (차액: ${diff}원)`) {
    super(message);
    this.name = 'FiscalYearUnbalancedError';
    this.diff = diff;
  }
}
