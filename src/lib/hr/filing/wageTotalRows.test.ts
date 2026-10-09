import { describe, expect, it } from 'vitest';
import { COMWEL_WAGE_TOTAL_2026 } from './forms/COMWEL_WAGE_TOTAL_2026';
import { buildWageTotalRows } from './wageTotalRows';
import { validateFiling } from './validateFiling';
import { aggregate, type PayrollInput } from '../yearEnd/aggregate.logic';

describe('wageTotalRows (§10-7)', () => {
  const samplePayrolls: PayrollInput[] = [
    {
      uid: 'user_1',
      employee_name: '홍길동',
      month: '2026-01',
      baseSalary: 2500000,
      meals: 100000,
    },
    {
      uid: 'user_1',
      employee_name: '홍길동',
      month: '2026-02',
      baseSalary: 2500000,
      meals: 100000,
    },
    {
      uid: 'user_2',
      employee_name: '이순신',
      month: '2026-01',
      baseSalary: 3000000,
      meals: 100000,
    },
  ];

  it('aggregate() 결과를 바탕으로 annual.gross -> annual_wage_total, monthsCount -> months_worked 행 구성', () => {
    const aggs = aggregate(samplePayrolls, 2026);
    const rows = buildWageTotalRows(COMWEL_WAGE_TOTAL_2026, {
      aggregates: aggs,
      period: 2026,
    });

    expect(rows).toHaveLength(2);

    const row1 = rows.find((r) => r.uid === 'user_1');
    expect(row1).toBeDefined();
    expect(row1?.employee_name).toBe('홍길동');
    expect(row1?.resident_no).toBe('');
    expect(row1?.period_year).toBe('2026');
    // 2개월치 gross (260만 * 2 = 520만)
    expect(row1?.annual_wage_total).toBe(5200000);
    expect(row1?.months_worked).toBe(2);

    const row2 = rows.find((r) => r.uid === 'user_2');
    expect(row2?.annual_wage_total).toBe(3100000);
    expect(row2?.months_worked).toBe(1);
  });

  it('excludedUids에 포함된 직원은 제외됨', () => {
    const aggs = aggregate(samplePayrolls, 2026);
    const rows = buildWageTotalRows(COMWEL_WAGE_TOTAL_2026, {
      aggregates: aggs,
      period: 2026,
      excludedUids: ['user_2'],
    });

    expect(rows).toHaveLength(1);
    expect(rows[0].uid).toBe('user_1');
  });

  it('장부 불일치 시 validateFiling에서 PREMIUM_MISMATCH 경고 발생', () => {
    const aggs = aggregate(samplePayrolls, 2026);
    const rows = buildWageTotalRows(COMWEL_WAGE_TOTAL_2026, {
      aggregates: aggs,
      period: 2026,
    });

    const res = validateFiling(COMWEL_WAGE_TOTAL_2026, rows, {
      skipRrn: true,
      ledgerTotals: {
        user_1: 5000000, // 실제 5200000과 불일치
        user_2: 3100000, // 일치
      },
    });

    expect(res.warnings).toHaveLength(1);
    expect(res.warnings[0]).toEqual(
      expect.objectContaining({
        uid: 'user_1',
        field: 'annual_wage_total',
        code: 'PREMIUM_MISMATCH',
      })
    );
  });
});
