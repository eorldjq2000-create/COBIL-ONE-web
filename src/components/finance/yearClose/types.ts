import type {
  FiscalYearStatus,
  FiscalYearChecklist,
  FiscalYearDoc,
  FiscalYearRange,
  YearClosePreview,
  SuspenseWarning,
} from '@/lib/finance/yearClose/types';
import type {
  YearCloseQueryResult,
  YearCloseStartResult,
  YearCloseExecuteResult,
  YearCloseReopenResult,
} from '@/services/finance/yearClose/types';

export type {
  FiscalYearStatus,
  FiscalYearChecklist,
  FiscalYearDoc,
  FiscalYearRange,
  YearClosePreview,
  SuspenseWarning,
  YearCloseQueryResult,
  YearCloseStartResult,
  YearCloseExecuteResult,
  YearCloseReopenResult,
};

export interface BalanceComparisonRow {
  code: string;
  name: string;
  category: string;
  closingBalance: number;
  openingBalance: number;
  diff: number;
  matched: boolean;
}
