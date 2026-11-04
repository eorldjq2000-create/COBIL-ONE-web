import { describe, it, expect } from 'vitest';
import { aggregateWithholding, classifyPayroll } from './aggregator';

describe('withholding aggregator', () => {
  const ym = '2026-10';

  it('classifyPayroll: tax_type 및 퇴사 상태에 따라 A01, A02, A04, A25 분류', () => {
    expect(classifyPayroll({ tax_type: 'FREELANCER_3_3' }, ym)).toBe('A25');
    expect(classifyPayroll({ tax_type: 'PART_TIME_EMPLOYMENT' }, ym)).toBe('A04');
    expect(classifyPayroll({ is_resigned: true }, ym)).toBe('A02');
    expect(classifyPayroll({ resigned_at: '2026-10-15' }, ym)).toBe('A02');
    expect(classifyPayroll({}, ym)).toBe('A01');
  });

  it('aggregateWithholding: 인원, 총지급액, 소득세, 지방소득세 1원 단위 정확한 집계 및 합계행 산출', () => {
    const samplePayrolls = [
      // 1. 일반 근로 (A01)
      {
        id: 'p1',
        employee_uid: 'u1',
        employee_name: '홍길동',
        gross_amount: 4000000,
        income_tax: 150000,
        local_tax: 15000,
      },
      // 2. 일반 근로 (A01)
      {
        id: 'p2',
        employee_uid: 'u2',
        employee_name: '이순신',
        gross_amount: 3500000,
        income_tax: 120000,
        local_tax: 12000,
      },
      // 3. 중도퇴사 (A02)
      {
        id: 'p3',
        employee_uid: 'u3',
        employee_name: '강감찬',
        gross_amount: 2000000,
        income_tax: 50000,
        local_tax: 5000,
        is_resigned: true,
      },
      // 4. 일용근로 (A04)
      {
        id: 'p4',
        employee_uid: 'u4',
        employee_name: '김알바',
        gross_amount: 1000000,
        tax_type: 'PART_TIME_EMPLOYMENT',
        income_tax: 10000,
        local_tax: 1000,
      },
      // 5. 프리랜서 3.3% (A25)
      {
        id: 'p5',
        employee_uid: 'u5',
        employee_name: '박프리',
        gross_amount: 3000000,
        tax_type: 'FREELANCER_3_3',
        income_tax: 90000,
        local_tax: 9000,
      },
    ];

    const sampleSeverances = [
      // 6. 퇴직소득 (A20)
      {
        id: 's1',
        employee_uid: 'u3',
        employee_name: '강감찬',
        severance_pay: 15000000,
        income_tax: 400000,
        local_tax: 40000,
      },
    ];

    const summary = aggregateWithholding(samplePayrolls, sampleSeverances, ym);

    expect(summary.year_month).toBe(ym);
    expect(summary.rows.length).toBe(5);

    // A01 검증
    const a01 = summary.rows.find((r) => r.code === 'A01')!;
    expect(a01.people).toBe(2);
    expect(a01.total_paid).toBe(7500000);
    expect(a01.income_tax).toBe(270000);
    expect(a01.local_tax).toBe(27000);

    // A02 검증
    const a02 = summary.rows.find((r) => r.code === 'A02')!;
    expect(a02.people).toBe(1);
    expect(a02.total_paid).toBe(2000000);

    // A04 검증
    const a04 = summary.rows.find((r) => r.code === 'A04')!;
    expect(a04.people).toBe(1);
    expect(a04.total_paid).toBe(1000000);

    // A20 검증
    const a20 = summary.rows.find((r) => r.code === 'A20')!;
    expect(a20.people).toBe(1);
    expect(a20.total_paid).toBe(15000000);
    expect(a20.income_tax).toBe(400000);

    // A25 검증
    const a25 = summary.rows.find((r) => r.code === 'A25')!;
    expect(a25.people).toBe(1);
    expect(a25.total_paid).toBe(3000000);
    expect(a25.income_tax).toBe(90000);

    // 총합계 검증
    expect(summary.total.people).toBe(6);
    expect(summary.total.total_paid).toBe(28500000);
    expect(summary.total.income_tax).toBe(820000);
    expect(summary.total.local_tax).toBe(82000);
  });
});
