import { describe, it, expect } from 'vitest';
import { compareWithLc, CompareResult } from './compareWithLc';

const baseLc = {
  lc_number: 'LC-2026-001',
  port_of_loading: 'KRPUS',
  port_of_discharge: 'CNSHA',
  latest_shipment_date: '2026-10-15',
  presentation_days: 21,
  amount: 100000,
  currency: 'USD',
  tolerance_pct: 5,
  max_gross_weight_kg: 5000,
  partial_shipment: 'ALLOWED',
};

const baseDocs = {
  bl: { port_of_loading: 'KRPUS', port_of_discharge: 'CNSHA', on_board_date: '2026-10-15', bl_number: 'BL001' },
  invoice: { lc_number: 'LC-2026-001', currency: 'USD', total_amount: 100000 },
  packing: { gross_weight_kg: 5000 },
};

const baseCtx = {
  presentation_date: '2026-10-20',
  today_kst: '2026-10-22',
  bank_holidays: [] as string[],
  confirmed_bl_numbers_for_lc: ['BL001'],
};

function run(docPatch: any = {}, lcPatch: any = {}, ctxPatch: any = {}): CompareResult {
  const d = {
    bl: { ...baseDocs.bl, ...(docPatch.bl || {}) },
    invoice: { ...baseDocs.invoice, ...(docPatch.invoice || {}) },
    packing: { ...baseDocs.packing, ...(docPatch.packing || {}) },
  };
  return compareWithLc(d, { ...baseLc, ...lcPatch }, { ...baseCtx, ...ctxPatch });
}

describe('compareWithLc.review2 - Attempt 2 Regressions and Edge Cases', () => {
  it('선적일 2026-02-30 (달력에 없는 날짜) -> UNVERIFIABLE', () => {
    const res = run({ bl: { on_board_date: '2026-02-30' } });
    expect(res.items.find(i => i.rule === '선적일')?.result).toBe('UNVERIFIABLE');
  });

  it('제시일 2026-02-30 (달력에 없는 날짜) -> UNVERIFIABLE', () => {
    const res = run({}, {}, { presentation_date: '2026-02-30' });
    expect(res.items.find(i => i.rule === '제시기간')?.result).toBe('UNVERIFIABLE');
    expect(res.items.find(i => i.rule === '은행 심사 5영업일 경과')?.result).toBe('UNVERIFIABLE');
  });

  it('제시일 abc (형식 오류) -> UNVERIFIABLE', () => {
    const res = run({}, {}, { presentation_date: 'abc' });
    expect(res.items.find(i => i.rule === '제시기간')?.result).toBe('UNVERIFIABLE');
    expect(res.items.find(i => i.rule === '은행 심사 5영업일 경과')?.result).toBe('UNVERIFIABLE');
  });

  it('LC 1.00 + 0% + 송장 1.0001 (통화 최소단위보다 잘게 쓴 금액) -> UNVERIFIABLE', () => {
    const res = run(
      { invoice: { total_amount: '1.0001', currency: 'USD' } },
      { amount: '1.00', currency: 'USD', tolerance_pct: 0 }
    );
    expect(res.items.find(i => i.rule === '송장 금액')?.result).toBe('UNVERIFIABLE');
    expect(res.items.find(i => i.rule === '송장 금액')?.note).toBe('금액 자릿수 확인 필요');
  });

  it('LC 1.00 + 5.6% (한도 1.05)에 송장 1.06 -> CANDIDATE, 1.05 -> MATCH', () => {
    const resCand = run(
      { invoice: { total_amount: '1.06', currency: 'USD' } },
      { amount: '1.00', currency: 'USD', tolerance_pct: 5.6 }
    );
    expect(resCand.items.find(i => i.rule === '송장 금액')?.result).toBe('CANDIDATE');

    const resMatch = run(
      { invoice: { total_amount: '1.05', currency: 'USD' } },
      { amount: '1.00', currency: 'USD', tolerance_pct: 5.6 }
    );
    expect(resMatch.items.find(i => i.rule === '송장 금액')?.result).toBe('MATCH');
  });

  it('LC 100000.00 + 5% + 105000.00 MATCH · 105000.01 CANDIDATE (회귀 검증)', () => {
    const resMatch = run(
      { invoice: { total_amount: '105000.00', currency: 'USD' } },
      { amount: '100000.00', currency: 'USD', tolerance_pct: 5 }
    );
    expect(resMatch.items.find(i => i.rule === '송장 금액')?.result).toBe('MATCH');

    const resCand = run(
      { invoice: { total_amount: '105000.01', currency: 'USD' } },
      { amount: '100000.00', currency: 'USD', tolerance_pct: 5 }
    );
    expect(resCand.items.find(i => i.rule === '송장 금액')?.result).toBe('CANDIDATE');
  });

  it('KRW 10,000,000 + 5% + 10,500,000 MATCH · 10,500,001 CANDIDATE (회귀 검증)', () => {
    const resMatch = run(
      { invoice: { total_amount: '10,500,000', currency: 'KRW' } },
      { amount: '10,000,000', currency: 'KRW', tolerance_pct: 5 }
    );
    expect(resMatch.items.find(i => i.rule === '송장 금액')?.result).toBe('MATCH');

    const resCand = run(
      { invoice: { total_amount: '10,500,001', currency: 'KRW' } },
      { amount: '10,000,000', currency: 'KRW', tolerance_pct: 5 }
    );
    expect(resCand.items.find(i => i.rule === '송장 금액')?.result).toBe('CANDIDATE');
  });
});
