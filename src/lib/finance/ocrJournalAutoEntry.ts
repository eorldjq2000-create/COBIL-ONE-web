/**
 * COBIL-ONE Finance - OCR Document Auto Journal Entry Engine (전표 자동 분개)
 * Converts OCR scanned tax invoices/receipts into double-entry accounting ledger entries.
 */

export interface JournalLineItem {
  accountCode: string; // 계정과목 코드 (예: '1460' 원재료, '1350' 부가세대급금, '2510' 외상매입금)
  accountName: string; // 계정과목명
  debit: number; // 차변 금액
  credit: number; // 대변 금액
}

export interface AutoJournalEntryResult {
  voucherNo: string; // 전표번호 (예: JV-20260805-001)
  voucherDate: string; // 전표일자 (YYYY-MM-DD)
  vendorName: string; // 거래처명
  bizNo?: string; // 사업자번호
  summary: string; // 적요
  lines: JournalLineItem[]; // 차변/대변 분개 항목
  totalDebit: number; // 차변 합계
  totalCredit: number; // 대변 합계
  isBalanced: boolean; // 차변 == 대변 검증
}

export interface InputOcrData {
  vendorName?: string;
  bizNo?: string;
  totalAmount?: number;
  taxAmount?: number;
  date?: string;
  expenseCategory?: 'RAW_MATERIAL' | 'SUPPLIES' | 'MEAL' | 'TRAVEL';
}

export function generateJournalEntryFromOcr(input: InputOcrData): AutoJournalEntryResult {
  const {
    vendorName = '미지정 거래처',
    bizNo = '',
    totalAmount = 0,
    taxAmount,
    date = new Date().toISOString().slice(0, 10),
    expenseCategory = 'RAW_MATERIAL',
  } = input;

  // 부가세 분리 연산 (taxAmount가 제공되지 않은 경우 10% 자동 계산)
  const vat = taxAmount !== undefined ? taxAmount : Math.round((totalAmount / 11) * 1);
  const supplyPrice = totalAmount - vat;

  // 계정과목 매핑
  let expenseCode = '1460';
  let expenseName = '원재료';

  if (expenseCategory === 'SUPPLIES') {
    expenseCode = '8120';
    expenseName = '소모품비';
  } else if (expenseCategory === 'MEAL') {
    expenseCode = '8110';
    expenseName = '복리후생비';
  } else if (expenseCategory === 'TRAVEL') {
    expenseCode = '8130';
    expenseName = '여비교통비';
  }

  const lines: JournalLineItem[] = [
    // 차변 1: 공급가액 (원재료 / 경비)
    {
      accountCode: expenseCode,
      accountName: expenseName,
      debit: supplyPrice,
      credit: 0,
    },
  ];

  // 차변 2: 부가세대급금 (부가세가 존재하는 경우)
  if (vat > 0) {
    lines.push({
      accountCode: '1350',
      accountName: '부가세대급금',
      debit: vat,
      credit: 0,
    });
  }

  // 대변: 외상매입금 (또는 미지급금)
  lines.push({
    accountCode: '2510',
    accountName: '외상매입금',
    debit: 0,
    credit: totalAmount,
  });

  const totalDebit = lines.reduce((acc, cur) => acc + cur.debit, 0);
  const totalCredit = lines.reduce((acc, cur) => acc + cur.credit, 0);

  const voucherNo = `JV-${date.replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`;

  return {
    voucherNo,
    voucherDate: date,
    vendorName,
    bizNo,
    summary: `[OCR 자동분개] ${vendorName} (${expenseName} 매입)`,
    lines,
    totalDebit,
    totalCredit,
    isBalanced: totalDebit === totalCredit,
  };
}
