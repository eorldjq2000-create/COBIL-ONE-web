import { AMOUNT_FIELDS } from './payrollJournal';

export function validateAmounts(data: Record<string, any>): string | null {
  for (const f of AMOUNT_FIELDS) {
    const v = data[f];
    if (v !== undefined && v !== null && v !== '') {
      const n = Number(v);
      if (isNaN(n) || !Number.isInteger(n) || n < 0) return `금액 필드(${f})는 0 이상의 정수여야 합니다.`;
    }
  }
  return null;
}

export function validateTaxOptions(data: Record<string, any>): string | null {
  const c = data.children_8_20, w = data.withholding_rate;
  if (c !== undefined && c !== null && c !== '' && (isNaN(Number(c)) || !Number.isInteger(Number(c)) || Number(c) < 0 || Number(c) > 20)) {
    return '8~20세 자녀 수는 0 이상 20 이하의 정수여야 합니다.';
  }
  if (w !== undefined && w !== null && w !== '' && ![80, 100, 120].includes(Number(w))) {
    return '원천징수 비율은 80, 100, 120 중 하나여야 합니다.';
  }
  return null;
}

export async function isPayrollMonthLocked(adminDb: any, company_code: string, month: string): Promise<boolean> {
  if (!month || !/^\d{4}-\d{2}$/.test(month)) return false;
  try {
    const snap = await adminDb.collection('Companies').doc(company_code).collection('PayrollLocks').doc(month).get();
    return Boolean(snap.exists && snap.data()?.locked);
  } catch { return false; }
}
