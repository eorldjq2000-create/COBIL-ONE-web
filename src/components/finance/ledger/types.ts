import { ACCOUNT_CHART } from '@/lib/finance/accountChart';

export interface AccountItem {
  id: string;
  code: string;
  name: string;
  category: string;
}

export interface LedgerDisplayLine {
  date: string;
  created_at: number;
  description: string;
  client_name?: string;
  debit: number;
  credit: number;
  entryId: string;
  balance: number;
}

export interface LedgerCalculationResult {
  accountInfo: AccountItem;
  carriedForwardBalance: number;
  displayLines: LedgerDisplayLine[];
  periodDebit: number;
  periodCredit: number;
  finalBalance: number;
}

export const DEFAULT_KOREAN_ACCOUNTS: AccountItem[] = ACCOUNT_CHART;
