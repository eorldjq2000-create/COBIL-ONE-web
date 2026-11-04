import {
  type FiscalYearChecklist,
  type FiscalYearDoc,
  type FiscalYearRange,
  type FiscalYearStatus,
  type YearClosePreview,
} from '@/lib/finance/yearClose';

export interface YearCloseQueryResult {
  year: number;
  status: FiscalYearStatus;
  range: FiscalYearRange;
  checklist: FiscalYearChecklist;
  preview: YearClosePreview;
  doc: FiscalYearDoc | null;
}

export interface YearCloseStartResult {
  success: boolean;
  year: number;
  status: 'CLOSING';
  checklist: FiscalYearChecklist;
}

export interface YearCloseExecuteResult {
  success: boolean;
  year: number;
  status: 'CLOSED';
  closing_entry_ids: string[];
  carryforward_entry_id: string;
  closed_at: string;
}

export interface YearCloseReopenResult {
  success: boolean;
  year: number;
  status: 'OPEN';
  reversal_entry_ids: string[];
}
