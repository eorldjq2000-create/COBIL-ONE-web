import { describe, it, expect } from 'vitest';
import { generateWithholdingExcel, generateWithholdingCsv } from './exportHelper';
import { WithholdingSummary } from './types';

describe('withholding export helper', () => {
  const summary: WithholdingSummary = {
    year_month: '2026-10',
    rows: [
      {
        code: 'A01',
        name: '근로소득(간이세액)',
        category: 'EARNED',
        people: 5,
        total_paid: 20000000,
        income_tax: 800000,
        local_tax: 80000,
        details: [
          {
            id: 'p1',
            employee_name: '홍길동',
            gross_paid: 4000000,
            income_tax: 160000,
            local_tax: 16000,
            payday: '2026-10-25',
          },
        ],
      },
    ],
    total: {
      code: 'TOTAL',
      name: '총합계',
      category: 'TOTAL',
      people: 5,
      total_paid: 20000000,
      income_tax: 800000,
      local_tax: 80000,
    },
    is_confirmed: true,
  };

  it('generateWithholdingCsv: 올바른 헤더와 행 데이터를 CSV 문자열로 생성', () => {
    const csv = generateWithholdingCsv(summary);
    expect(csv).toContain('서식코드,소득구분,구분분류,인원,총지급액(원),소득세(원),지방소득세(원)');
    expect(csv).toContain('"A01"');
    expect(csv).toContain('20000000');
    expect(csv).toContain('"TOTAL"');
  });

  it('generateWithholdingExcel: 유효한 Excel Buffer 생성', async () => {
    const buffer = await generateWithholdingExcel(summary);
    expect(buffer).toBeDefined();
    expect(buffer.length).toBeGreaterThan(100);
    // PK\x03\x04 is standard zip/xlsx magic header
    expect(buffer[0]).toBe(0x50);
    expect(buffer[1]).toBe(0x4b);
  });
});
