export interface StandardTransaction {
  hash: string;
  date: string;
  summary: string;
  amount: number;
  type: 'DEPOSIT' | 'WITHDRAWAL';
}

export function generateTxHash(accountNo: string, date: string, amount: number, summary: string): string {
  return `${accountNo}_${date.replace(/\s+/g, '')}_${amount}_${summary.trim()}`;
}

export function parseBankExcelRow(accountNo: string, row: Record<string, any>): StandardTransaction | null {
  const date = row['거래일시'] || row['처리일자'] || row['Date'] || new Date().toISOString().split('T')[0];
  const summary = row['적요'] || row['내용'] || row['Summary'] || '입출금 거래';
  const deposit = Number(row['입금액'] || row['맡기신금액'] || row['Deposit'] || 0);
  const withdrawal = Number(row['출금액'] || row['찾으신금액'] || row['Withdrawal'] || 0);

  if (deposit === 0 && withdrawal === 0) return null;

  const amount = deposit > 0 ? deposit : withdrawal;
  const type = deposit > 0 ? 'DEPOSIT' : 'WITHDRAWAL';
  const hash = generateTxHash(accountNo, date, amount, summary);

  return { hash, date, summary, amount, type };
}
