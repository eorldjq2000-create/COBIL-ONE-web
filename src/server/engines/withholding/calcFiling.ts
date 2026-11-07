// Origin: src/lib/hr/withholding/aggregator.ts:1-131, constants.ts:1-66
import {
  FilingPayrollItem,
  FilingResult,
  FilingRow,
  FilingSeveranceItem,
  MAX_BIGINT,
} from './types';

const B0 = BigInt(0);
const B10 = BigInt(10);

const META: Record<string, { name: string; category: string }> = {
  A01: { name: '근로소득(간이세액)', category: 'EARNED' },
  A02: { name: '근로소득(중도퇴사)', category: 'EARNED' },
  A04: { name: '근로소득(일용근로)', category: 'EARNED' },
  A20: { name: '퇴직소득', category: 'RETIREMENT' },
  A25: { name: '사업소득(매월징수)', category: 'BUSINESS' },
};

function classifyPayroll(p: FilingPayrollItem, yearMonth: string): string {
  const taxType = (p.taxType || '').trim().toUpperCase();
  if (taxType === 'FREELANCER_3_3' || taxType === '3.3%') return 'A25';
  if (taxType === 'PART_TIME_EMPLOYMENT' || taxType === 'DAILY') return 'A04';
  if (p.is_resigned || p.resigned) return 'A02';
  const resignedAt = (p.resignedAt || p.resigned_at || '').trim();
  if (resignedAt.startsWith(yearMonth)) return 'A02';
  return 'A01';
}

function addSafe(a: bigint, b: bigint, label: string): bigint {
  if (b < B0) throw new Error(`INVALID_AMOUNT: negative amount in ${label}`);
  if (b > MAX_BIGINT) throw new Error(`AMOUNT_OUT_OF_RANGE: ${label} exceeds max bigint`);
  const sum = a + b;
  if (sum > MAX_BIGINT) throw new Error(`OVERFLOW: sum of ${label} exceeds max bigint`);
  return sum;
}

export function calculateFiling(
  payrolls: FilingPayrollItem[] = [],
  yearMonth: string,
  severances: FilingSeveranceItem[] = []
): FilingResult {
  const groups: Record<string, { people: number; total_paid: bigint; income_tax: bigint; local_tax: bigint }> = {
    A01: { people: 0, total_paid: B0, income_tax: B0, local_tax: B0 },
    A02: { people: 0, total_paid: B0, income_tax: B0, local_tax: B0 },
    A04: { people: 0, total_paid: B0, income_tax: B0, local_tax: B0 },
    A20: { people: 0, total_paid: B0, income_tax: B0, local_tax: B0 },
    A25: { people: 0, total_paid: B0, income_tax: B0, local_tax: B0 },
  };

  for (const p of payrolls) {
    const code = classifyPayroll(p, yearMonth);
    const target = groups[code] || groups.A01;
    target.people += 1;
    target.total_paid = addSafe(target.total_paid, p.gross, 'gross');
    target.income_tax = addSafe(target.income_tax, p.incomeTax, 'incomeTax');
    target.local_tax = addSafe(target.local_tax, p.localTax, 'localTax');
  }

  for (const s of severances) {
    const target = groups.A20;
    target.people += 1;
    target.total_paid = addSafe(target.total_paid, s.gross, 'gross');
    target.income_tax = addSafe(target.income_tax, s.incomeTax, 'incomeTax');
    const loc = s.localTax !== undefined ? s.localTax : (s.incomeTax / B10 / B10) * B10;
    target.local_tax = addSafe(target.local_tax, loc, 'localTax');
  }

  const order = ['A01', 'A02', 'A04', 'A20', 'A25'];
  const rows: FilingRow[] = order.map((code) => {
    const meta = META[code];
    const data = groups[code];
    return {
      code,
      name: meta?.name || code,
      category: meta?.category || 'EARNED',
      people: data.people,
      total_paid: data.total_paid,
      income_tax: data.income_tax,
      local_tax: data.local_tax,
    };
  });

  const total: FilingRow = {
    code: 'TOTAL',
    name: '총합계',
    category: 'TOTAL',
    people: rows.reduce((sum, r) => sum + r.people, 0),
    total_paid: rows.reduce((sum, r) => sum + r.total_paid, B0),
    income_tax: rows.reduce((sum, r) => sum + r.income_tax, B0),
    local_tax: rows.reduce((sum, r) => sum + r.local_tax, B0),
  };

  return {
    year_month: yearMonth,
    rows,
    total,
    is_confirmed: false,
  };
}
