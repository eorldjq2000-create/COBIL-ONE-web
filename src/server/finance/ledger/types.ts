export type NormalSide = 'DEBIT' | 'CREDIT';

export interface TrialBalanceQuery {
  from: string;
  to: string;
  tax_unit_id?: string;
}

export interface TrialBalanceAccountRow {
  account_id: string;
  code: string;
  name: string;
  normal_side: NormalSide;
  opening_debit: string;
  opening_credit: string;
  period_debit: string;
  period_credit: string;
  closing_debit: string;
  closing_credit: string;
}

export interface TrialBalanceTotals {
  opening_debit: string;
  opening_credit: string;
  period_debit: string;
  period_credit: string;
  closing_debit: string;
  closing_credit: string;
  balanced: boolean;
}

export interface TrialBalanceResponse {
  from: string;
  to: string;
  rows: TrialBalanceAccountRow[];
  totals: TrialBalanceTotals;
  balanced: boolean;
}

export interface GeneralLedgerQuery {
  account_id: string;
  from: string;
  to: string;
  tax_unit_id?: string;
  limit?: number;
  cursor?: string;
}

export interface GeneralLedgerRow {
  posting_date: string;
  document_no: string;
  description: string;
  debit: string;
  credit: string;
  running_balance: string;
  journal_entry_id: string;
}

export interface GeneralLedgerResponse {
  account_id: string;
  code: string;
  name: string;
  normal_side: NormalSide;
  from: string;
  to: string;
  opening_balance: string;
  rows: GeneralLedgerRow[];
  closing_balance: string;
  next_cursor: string | null;
}
