export type WithholdingCode = 'A01' | 'A02' | 'A04' | 'A20' | 'A25' | 'A40' | 'TOTAL';

export interface WithholdingPersonDetail {
  id: string;
  employee_uid?: string;
  employee_name: string;
  gross_paid: number;
  income_tax: number;
  local_tax: number;
  tax_type?: string;
  payday?: string;
}

export interface WithholdingRow {
  code: string;
  name: string;
  category: string;
  people: number;
  total_paid: number;
  income_tax: number;
  local_tax: number;
  details?: WithholdingPersonDetail[];
}

export interface WithholdingSummary {
  year_month: string;
  rows: WithholdingRow[];
  total: WithholdingRow;
  confirmed_at?: string | null;
  confirmed_by?: string | null;
  is_confirmed: boolean;
}

export interface WithholdingSnapshot {
  year_month: string;
  status: 'CONFIRMED';
  confirmed_at: string;
  confirmed_by: string;
  rows: WithholdingRow[];
  total: WithholdingRow;
  payroll_ids: string[];
  severance_ids: string[];
}

export interface WithholdingRowDiff {
  code: string;
  name: string;
  diff_people: number;
  diff_total_paid: number;
  diff_income_tax: number;
  diff_local_tax: number;
}

export interface WithholdingDiff {
  has_diff: boolean;
  diff_people: number;
  diff_total_paid: number;
  diff_income_tax: number;
  diff_local_tax: number;
  row_diffs: WithholdingRowDiff[];
}

export interface UnconfirmedPayrollItem {
  id: string;
  employee_uid?: string;
  employee_name: string;
  month: string;
  status: string;
  gross_amount: number;
}
