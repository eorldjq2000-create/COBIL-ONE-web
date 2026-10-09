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

describe('compareWithLc - 20 Discrepancy Scenarios & Partial Shipment', () => {
  it('시나리오 1: 선적항 다름 -> CANDIDATE', () => {
    const res = run({ bl: { port_of_loading: 'KRINC' } });
    expect(res.items.find(i => i.rule === '선적항')?.result).toBe('CANDIDATE');
  });

  it('시나리오 2: 선적항 별칭 같음 (PUSAN vs KRPUS) -> MATCH', () => {
    const res = run({ bl: { port_of_loading: 'PUSAN' } });
    expect(res.items.find(i => i.rule === '선적항')?.result).toBe('MATCH');
  });

  it('시나리오 3: 선적항 코드화 불가 -> UNVERIFIABLE', () => {
    const res = run({ bl: { port_of_loading: 'UNKNOWN_PORT' } });
    expect(res.items.find(i => i.rule === '선적항')?.result).toBe('UNVERIFIABLE');
  });

  it('시나리오 4: 양륙항 다름 -> CANDIDATE', () => {
    const res = run({ bl: { port_of_discharge: 'USLAX' } });
    expect(res.items.find(i => i.rule === '양륙항')?.result).toBe('CANDIDATE');
  });

  it('시나리오 5: 양륙항 별칭 같음 (SHANGHAI vs CNSHA) -> MATCH', () => {
    const res = run({ bl: { port_of_discharge: 'SHANGHAI' } });
    expect(res.items.find(i => i.rule === '양륙항')?.result).toBe('MATCH');
  });

  it('시나리오 6: 양륙항 코드화 불가 -> UNVERIFIABLE', () => {
    const res = run({ bl: { port_of_discharge: 'XYZ_NO_PORT' } });
    expect(res.items.find(i => i.rule === '양륙항')?.result).toBe('UNVERIFIABLE');
  });

  it('시나리오 7: 선적일 = 최종일 -> MATCH', () => {
    const res = run({ bl: { on_board_date: '2026-10-15' } }, { latest_shipment_date: '2026-10-15' });
    expect(res.items.find(i => i.rule === '선적일')?.result).toBe('MATCH');
  });

  it('시나리오 8: 선적일 하루 뒤 -> CANDIDATE', () => {
    const res = run({ bl: { on_board_date: '2026-10-16' } }, { latest_shipment_date: '2026-10-15' });
    expect(res.items.find(i => i.rule === '선적일')?.result).toBe('CANDIDATE');
  });

  it('시나리오 9: 제시기간 21일째 -> MATCH', () => {
    const res = run({ bl: { on_board_date: '2026-09-01' } }, { presentation_days: 21 }, { presentation_date: '2026-09-22' });
    expect(res.items.find(i => i.rule === '제시기간')?.result).toBe('MATCH');
  });

  it('시나리오 10: 제시기간 22일째 -> CANDIDATE', () => {
    const res = run({ bl: { on_board_date: '2026-09-01' } }, { presentation_days: 21 }, { presentation_date: '2026-09-23' });
    expect(res.items.find(i => i.rule === '제시기간')?.result).toBe('CANDIDATE');
  });

  it('시나리오 11: 신용장 제시기간 10일 설정 (10일째 MATCH, 11일째 CANDIDATE)', () => {
    const m = run({ bl: { on_board_date: '2026-09-01' } }, { presentation_days: 10 }, { presentation_date: '2026-09-11' });
    expect(m.items.find(i => i.rule === '제시기간')?.result).toBe('MATCH');
    const c = run({ bl: { on_board_date: '2026-09-01' } }, { presentation_days: 10 }, { presentation_date: '2026-09-12' });
    expect(c.items.find(i => i.rule === '제시기간')?.result).toBe('CANDIDATE');
  });

  it('시나리오 12: 5영업일 경계 (주말·공휴일 포함)', () => {
    const m = run({}, {}, { presentation_date: '2026-10-09', today_kst: '2026-10-16' });
    expect(m.items.find(i => i.rule === '은행 심사 5영업일 경과')?.result).toBe('MATCH');
    const c = run({}, {}, { presentation_date: '2026-10-09', today_kst: '2026-10-19' });
    expect(c.items.find(i => i.rule === '은행 심사 5영업일 경과')?.result).toBe('CANDIDATE');
  });

  it('시나리오 13: Stale B/L (오늘 기준)', () => {
    const m = run({ bl: { on_board_date: '2026-09-01' } }, { presentation_days: 21 }, { today_kst: '2026-09-22' });
    expect(m.items.find(i => i.rule === 'Stale B/L')?.result).toBe('MATCH');
    const c = run({ bl: { on_board_date: '2026-09-01' } }, { presentation_days: 21 }, { today_kst: '2026-09-23' });
    expect(c.items.find(i => i.rule === 'Stale B/L')?.result).toBe('CANDIDATE');
  });

  it('시나리오 14: 최대 중량 없음 -> UNVERIFIABLE', () => {
    const res = run({}, { max_gross_weight_kg: null, max_weight_kg: null });
    expect(res.items.find(i => i.rule === '총중량')?.result).toBe('UNVERIFIABLE');
  });

  it('시나리오 15: 최대 중량 초과 -> CANDIDATE', () => {
    const res = run({ packing: { gross_weight_kg: 5001 } }, { max_gross_weight_kg: 5000 });
    expect(res.items.find(i => i.rule === '총중량')?.result).toBe('CANDIDATE');
  });

  it('시나리오 16: 최대 중량 같음 -> MATCH', () => {
    const res = run({ packing: { gross_weight_kg: 5000 } }, { max_gross_weight_kg: 5000 });
    expect(res.items.find(i => i.rule === '총중량')?.result).toBe('MATCH');
  });

  it('시나리오 17: 금액 허용오차 5% 경계 안 -> MATCH', () => {
    const res = run({ invoice: { total_amount: 105000 } }, { amount: 100000, tolerance_pct: 5 });
    expect(res.items.find(i => i.rule === '송장 금액')?.result).toBe('MATCH');
  });

  it('시나리오 18: 금액 허용오차 5% 경계 밖 -> CANDIDATE', () => {
    const res = run({ invoice: { total_amount: 105000.01 } }, { amount: 100000, tolerance_pct: 5 });
    expect(res.items.find(i => i.rule === '송장 금액')?.result).toBe('CANDIDATE');
  });

  it('시나리오 19: 통화 다름 -> CANDIDATE', () => {
    const res = run({ invoice: { currency: 'EUR' } }, { currency: 'USD' });
    expect(res.items.find(i => i.rule === '송장 금액')?.result).toBe('CANDIDATE');
  });

  it('시나리오 20: 송장 신용장 번호 다름·없음', () => {
    const diff = run({ invoice: { lc_number: 'LC-DIFFERENT' } }, { lc_number: 'LC-2026-001' });
    expect(diff.items.find(i => i.rule === '송장의 신용장 번호')?.result).toBe('CANDIDATE');
    const empty = run({ invoice: { lc_number: '' } });
    expect(empty.items.find(i => i.rule === '송장의 신용장 번호')?.result).toBe('UNVERIFIABLE');
  });

  it('분할선적 3종 (§8-32)', () => {
    const res2 = run({}, { partial_shipment: 'PROHIBITED' }, { confirmed_bl_numbers_for_lc: ['BL001', 'BL002'] });
    expect(res2.items.find(i => i.rule === '분할선적')?.result).toBe('CANDIDATE');

    const res1 = run({}, { partial_shipment: 'PROHIBITED' }, { confirmed_bl_numbers_for_lc: ['BL001'] });
    expect(res1.items.find(i => i.rule === '분할선적')?.result).toBe('UNVERIFIABLE');

    const resAllowed = run({}, { partial_shipment: 'ALLOWED' });
    expect(resAllowed.items.find(i => i.rule === '분할선적')).toBeUndefined();
  });

  it('결과 객체를 JSON으로 직렬화했을 때 단정어 0건', () => {
    const allResults = [
      run(),
      run({ bl: { port_of_loading: 'UNKNOWN' } }),
      run({ invoice: { total_amount: 999999 } }),
      run({}, { partial_shipment: 'PROHIBITED' }, { confirmed_bl_numbers_for_lc: ['BL01', 'BL02'] }),
    ];
    for (const r of allResults) {
      const json = JSON.stringify(r);
      expect(/(합격|적합|PASS|COMPLIANT)/.test(json)).toBe(false);
    }
  });
});
