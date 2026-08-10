export interface StandardTransaction {
  hash: string;
  date: string;
  summary: string;
  amount: number;
  type: 'DEPOSIT' | 'WITHDRAWAL';
}

import { classifyMerchant } from './cardClassifier';

export interface StandardCardTransaction {
  hash: string;
  card_no: string;
  approved_at: string;
  merchant_name: string;
  amount: number;
  supply_value: number;
  tax_value: number;
  deductibleStatus: 'DEDUCTIBLE' | 'NON_DEDUCTIBLE';
  categoryRecommendation: string;
  entryType: 'MANUAL' | 'AUTO';
  isScrapped: boolean;
}

export interface StandardTaxInvoice {
  hash: string;
  type: '매출' | '매입';
  client: string;
  supply_amount: number;
  tax_amount: number;
  date: string;
  app_no: string;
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

export function parseCardExcelRow(row: Record<string, any>): StandardCardTransaction | null {
  const rawAmount = Number(row['승인금액'] || row['이용금액'] || row['결제금액'] || row['Amount'] || 0);
  const merchantRaw = row['가맹점명'] || row['이용가맹점'] || row['상호'] || row['Merchant'];

  if (!rawAmount && !merchantRaw) return null;

  const approved_at = row['승인일시'] || row['이용일시'] || row['거래일시'] || row['승인일자'] || row['Date'] || new Date().toISOString().split('T')[0];
  const merchant_name = String(merchantRaw || '수동 카드 거래처').trim();
  const amount = Math.abs(rawAmount);
  const supply_value = Number(row['공급가액'] || row['공급가'] || Math.round(amount / 1.1));
  const tax_value = Number(row['부가세'] || row['세금'] || row['부가세액'] || (amount - supply_value));
  const card_no = row['카드번호'] || row['카드'] || '수동입력-법인카드';

  const hash = `CARD_${approved_at.replace(/\s+/g, '')}_${amount}_${merchant_name}`;

  return {
    hash,
    card_no,
    approved_at,
    merchant_name,
    amount,
    supply_value,
    tax_value,
    deductibleStatus: 'DEDUCTIBLE',
    categoryRecommendation: classifyMerchant(merchant_name).name,
    entryType: 'MANUAL',
    isScrapped: true,
  };
}

export function parseTaxInvoiceExcelRow(row: Record<string, any>): StandardTaxInvoice | null {
  const supply_amount = Number(row['공급가액'] || row['공급가'] || row['SupplyAmount'] || 0);
  const clientRaw = row['공급받는자상호'] || row['공급자상호'] || row['거래처명'] || row['거래처'] || row['Client'];

  if (!supply_amount && !clientRaw) return null;

  const date = row['작성일자'] || row['발급일자'] || row['거래일자'] || row['Date'] || new Date().toISOString().split('T')[0];
  const client = String(clientRaw || '수동 세금계산서 거래처').trim();
  const tax_amount = Number(row['세액'] || row['부가세액'] || row['TaxAmount'] || Math.round(supply_amount * 0.1));
  const rawType = row['구분'] || row['유형'] || row['Type'] || '';
  const type: '매출' | '매입' = (String(rawType).includes('매출') || String(rawType).toUpperCase().includes('SALES')) ? '매출' : '매입';
  const app_no = row['승인번호'] || row['문서번호'] || row['국세청승인번호'] || `NTS-${Date.now()}`;

  const hash = `TAX_${date.replace(/\s+/g, '')}_${supply_amount}_${client}`;

  return {
    hash,
    type,
    client,
    supply_amount,
    tax_amount,
    date,
    app_no,
  };
}
