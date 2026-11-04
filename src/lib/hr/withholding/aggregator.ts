import { WITHHOLDING_CODES } from './constants';
import { WithholdingPersonDetail, WithholdingRow, WithholdingSummary } from './types';

function toInt(val: any): number {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return Math.floor(val);
  }
  const n = Number(val);
  return Number.isFinite(n) ? Math.floor(n) : 0;
}

export function classifyPayroll(payroll: any, yearMonth: string): string {
  const taxType = (payroll.tax_type || '').toUpperCase();

  // 1. 사업소득 3.3% 프리랜서
  if (taxType === 'FREELANCER_3_3' || taxType === '3.3%') {
    return 'A25';
  }

  // 2. 일용직 및 단기 알바
  if (taxType === 'PART_TIME_EMPLOYMENT' || taxType === 'DAILY') {
    return 'A04';
  }

  // 3. 중도퇴사자 판별
  if (payroll.is_resigned || payroll.resigned) {
    return 'A02';
  }
  if (typeof payroll.resigned_at === 'string' && payroll.resigned_at.startsWith(yearMonth)) {
    return 'A02';
  }

  // 4. 일반 계속 근로자 (간이세액)
  return 'A01';
}

export function aggregateWithholding(
  payrolls: any[] = [],
  severances: any[] = [],
  yearMonth: string
): WithholdingSummary {
  const groups: Record<string, { people: number; total_paid: number; income_tax: number; local_tax: number; details: WithholdingPersonDetail[] }> = {
    A01: { people: 0, total_paid: 0, income_tax: 0, local_tax: 0, details: [] },
    A02: { people: 0, total_paid: 0, income_tax: 0, local_tax: 0, details: [] },
    A04: { people: 0, total_paid: 0, income_tax: 0, local_tax: 0, details: [] },
    A20: { people: 0, total_paid: 0, income_tax: 0, local_tax: 0, details: [] },
    A25: { people: 0, total_paid: 0, income_tax: 0, local_tax: 0, details: [] },
  };

  // 급여 집계
  for (const p of payrolls) {
    const code = classifyPayroll(p, yearMonth);
    const target = groups[code] || groups.A01;

    const gross = toInt(p.gross_amount ?? p.gross_salary ?? p.base_salary ?? 0);
    const incTax = toInt(p.income_tax ?? p.incomeTax ?? 0);
    const locTax = toInt(p.local_tax ?? p.localTax ?? (Math.floor(incTax * 0.1) / 10) * 10);

    target.people += 1;
    target.total_paid += gross;
    target.income_tax += incTax;
    target.local_tax += locTax;

    target.details.push({
      id: p.id || String(Math.random()),
      employee_uid: p.employee_uid,
      employee_name: p.employee_name || '이름 없음',
      gross_paid: gross,
      income_tax: incTax,
      local_tax: locTax,
      tax_type: p.tax_type,
      payday: p.payment_date || p.paid_at || `${yearMonth}-25`,
    });
  }

  // 퇴직소득 집계 (A20)
  for (const s of severances) {
    const target = groups.A20;
    const gross = toInt(s.severance_pay ?? s.total_amount ?? s.amount ?? 0);
    const incTax = toInt(s.income_tax ?? s.tax_amount ?? 0);
    const locTax = toInt(s.local_tax ?? (Math.floor(incTax * 0.1) / 10) * 10);

    target.people += 1;
    target.total_paid += gross;
    target.income_tax += incTax;
    target.local_tax += locTax;

    target.details.push({
      id: s.id || String(Math.random()),
      employee_uid: s.employee_uid,
      employee_name: s.employee_name || '퇴직자',
      gross_paid: gross,
      income_tax: incTax,
      local_tax: locTax,
      payday: s.paid_at || s.retire_date || `${yearMonth}-28`,
    });
  }

  const order = ['A01', 'A02', 'A04', 'A20', 'A25'];
  const rows: WithholdingRow[] = order.map((code) => {
    const meta = WITHHOLDING_CODES[code];
    const data = groups[code];
    return {
      code,
      name: meta?.name || code,
      category: meta?.category || 'EARNED',
      people: data.people,
      total_paid: data.total_paid,
      income_tax: data.income_tax,
      local_tax: data.local_tax,
      details: data.details,
    };
  });

  const total: WithholdingRow = {
    code: 'TOTAL',
    name: '총합계',
    category: 'TOTAL',
    people: rows.reduce((sum, r) => sum + r.people, 0),
    total_paid: rows.reduce((sum, r) => sum + r.total_paid, 0),
    income_tax: rows.reduce((sum, r) => sum + r.income_tax, 0),
    local_tax: rows.reduce((sum, r) => sum + r.local_tax, 0),
  };

  return {
    year_month: yearMonth,
    rows,
    total,
    is_confirmed: false,
  };
}
