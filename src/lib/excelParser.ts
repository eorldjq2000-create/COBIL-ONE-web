export interface StandardTransaction {
  hash: string;
  date: string;
  summary: string;
  amount: number;
  type: 'DEPOSIT' | 'WITHDRAWAL';
}

import { classifyMerchant } from './cardClassifier'; import { vatOf } from './sales/orderAmounts';
import { toKstDateString } from './kst';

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
  type_explicit: boolean;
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
  const date = row['거래일시'] || row['처리일자'] || row['Date'] || toKstDateString();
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

  const approved_at = row['승인일시'] || row['이용일시'] || row['거래일시'] || row['승인일자'] || row['Date'] || toKstDateString();
  const merchant_name = String(merchantRaw || '수동 카드 거래처').trim();
  const amount = Math.abs(rawAmount);

  const rawSupply = row['공급가액'] ?? row['공급가'] ?? row['SupplyValue'];
  const supply_value = (rawSupply !== undefined && rawSupply !== null && rawSupply !== '')
    ? Number(rawSupply)
    : Math.round(amount / 1.1);

  // 세액 칸이 숫자 0 이면 0 그대로 (빈 칸일 때만 추정)
  const rawTax = row['부가세'] ?? row['세금'] ?? row['부가세액'] ?? row['TaxValue'];
  let tax_value: number;
  if (rawTax !== undefined && rawTax !== null && String(rawTax).trim() !== '') {
    tax_value = Number(rawTax);
  } else {
    tax_value = amount - supply_value;
  }

  const card_no = row['카드번호'] || row['카드'] || '수동입력-법인카드';

  // 카드 거래 공제 여부는 원본 칸이 있으면 그 값, 없을 때만 기본값 ('DEDUCTIBLE')
  const rawDeductible = row['공제여부'] ?? row['공제구분'] ?? row['과세구분'] ?? row['DeductibleStatus'] ?? row['공제'];
  let deductibleStatus: 'DEDUCTIBLE' | 'NON_DEDUCTIBLE' = 'DEDUCTIBLE';
  if (rawDeductible !== undefined && rawDeductible !== null && String(rawDeductible).trim() !== '') {
    const dStr = String(rawDeductible).trim();
    if (dStr.includes('불공제') || dStr.toUpperCase().includes('NON') || dStr.includes('비공제') || dStr === 'N') {
      deductibleStatus = 'NON_DEDUCTIBLE';
    } else {
      deductibleStatus = 'DEDUCTIBLE';
    }
  }

  const hash = `CARD_${approved_at.replace(/\s+/g, '')}_${amount}_${merchant_name}`;

  return {
    hash,
    card_no,
    approved_at,
    merchant_name,
    amount,
    supply_value,
    tax_value,
    deductibleStatus,
    categoryRecommendation: classifyMerchant(merchant_name).name,
    entryType: 'MANUAL',
    isScrapped: true,
  };
}

export function parseTaxInvoiceExcelRow(row: Record<string, any>): StandardTaxInvoice | null {
  const rawSupply = row['공급가액'] ?? row['공급가'] ?? row['SupplyAmount'];
  const supply_amount = Number(rawSupply || 0);
  const clientRaw = row['공급받는자상호'] || row['공급자상호'] || row['거래처명'] || row['거래처'] || row['Client'];

  if (!supply_amount && !clientRaw) return null;

  const rawDate = row['작성일자'] || row['발급일자'] || row['거래일자'] || row['Date'];
  let date: string;
  if (rawDate instanceof Date) {
    date = isNaN(rawDate.getTime()) ? toKstDateString() : rawDate.toISOString().slice(0, 10);
  } else if (rawDate !== undefined && rawDate !== null && String(rawDate).trim() !== '') {
    date = String(rawDate).trim();
  } else {
    date = toKstDateString();
  }
  const client = String(clientRaw || '수동 세금계산서 거래처').trim();

  // 세액 칸이 숫자 0 이면 0 그대로 (빈 칸일 때만 10% 추정)
  const rawTax = row['세액'] ?? row['부가세액'] ?? row['TaxAmount'];
  let tax_amount: number;
  if (rawTax !== undefined && rawTax !== null && String(rawTax).trim() !== '') {
    tax_amount = Number(rawTax);
  } else {
    tax_amount = vatOf(supply_amount);
  }

  const typeCandidates = [row['구분'], row['유형'], row['Type']];
  const rawTypeVal = typeCandidates.find(
    (v) => v !== undefined && v !== null && String(v).trim() !== ''
  );
  const type_explicit = rawTypeVal !== undefined;
  const rawType = rawTypeVal !== undefined ? String(rawTypeVal).trim() : '';
  const type: '매출' | '매입' =
    rawType.includes('매출') || rawType.toUpperCase().includes('SALES') ? '매출' : '매입';
  const app_no = row['승인번호'] || row['문서번호'] || row['국세청승인번호'] || `NTS-${Date.now()}`;

  const hash = `TAX_${date.replace(/\s+/g, '')}_${supply_amount}_${client}`;

  return {
    hash,
    type,
    type_explicit,
    client,
    supply_amount,
    tax_amount,
    date,
    app_no,
  };
}
