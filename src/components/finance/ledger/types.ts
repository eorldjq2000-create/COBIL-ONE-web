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

export const DEFAULT_KOREAN_ACCOUNTS: AccountItem[] = [
  { id: '101', code: '101', name: '현금', category: '자산' },
  { id: '103', code: '103', name: '보통예금', category: '자산' },
  { id: '108', code: '108', name: '외상매출금', category: '자산' },
  { id: '120', code: '120', name: '미수금', category: '자산' },
  { id: '146', code: '146', name: '상품', category: '자산' },
  { id: '251', code: '251', name: '외상매입금', category: '부채' },
  { id: '253', code: '253', name: '미지급금', category: '부채' },
  { id: '254', code: '254', name: '예수금', category: '부채' },
  { id: '331', code: '331', name: '자본금', category: '자본' },
  { id: '401', code: '401', name: '매출', category: '수익' },
  { id: '801', code: '801', name: '급여', category: '비용' },
  { id: '811', code: '811', name: '복리후생비', category: '비용' },
  { id: '812', code: '812', name: '여비교통비', category: '비용' },
  { id: '813', code: '813', name: '접대비', category: '비용' },
  { id: '814', code: '814', name: '통신비', category: '비용' },
  { id: '815', code: '815', name: '수도광열비', category: '비용' },
  { id: '816', code: '816', name: '세금과공과', category: '비용' },
  { id: '819', code: '819', name: '임차료', category: '비용' },
  { id: '820', code: '820', name: '수선비', category: '비용' },
  { id: '822', code: '822', name: '차량유지비', category: '비용' },
  { id: '830', code: '830', name: '소모품비', category: '비용' },
  { id: '831', code: '831', name: '수수료비용', category: '비용' },
  { id: '833', code: '833', name: '광고선전비', category: '비용' }
];
