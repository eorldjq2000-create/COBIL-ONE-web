import type { ControlMode } from './calc';

export interface AmountRow {
  id: string;
  date: string;
  account_id: string | null;
  dimension_id: string | null;
  amount_krw: string;
}
export interface ExpenseRow extends AmountRow {
  claim_id: string;
  status: string;
}
export interface CardRow extends AmountRow {
  original_transaction_id: string | null;
}
export interface Sources {
  journals: Array<AmountRow & { source_type: string | null; source_id: string | null }>;
  expenses: ExpenseRow[];
  cards: CardRow[];
  claims: Array<{ card_id: string; expense_line_id: string; amount_krw: string }>;
}
export interface BudgetLine {
  id: string;
  account_id: string;
  dimension_id: string | null;
  amount_krw: string;
}
export interface BudgetHeader {
  id: string;
  branch_id: string | null;
  tax_unit_id: string | null;
  fiscal_year_id: string;
  control_mode: ControlMode;
  status: string;
}
export interface BudgetPeriod {
  period_no: number;
  starts_on: string;
  ends_on: string;
  status: string;
}
export interface BudgetData {
  header: BudgetHeader;
  period: BudgetPeriod;
  lines: BudgetLine[];
  sources: Sources;
  controlMode: ControlMode;
}
