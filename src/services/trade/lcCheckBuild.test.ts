import { describe, expect, it } from 'vitest';
import { buildLcCheck } from './lcCheckBuild';

describe('lcCheckBuild', () => {
  const lcId = 'LC_100';
  const uid = 'user_1';

  const makeParams = (overrides: any = {}) => ({
    lcId,
    lc: { rev: 1, ...overrides.lc },
    self: { id: 'bl_1', rev: 1, doc_type: 'BL' as const, fields: {}, ...overrides.self },
    others: overrides.others ?? [],
    confirmedBlNumbers: overrides.confirmedBlNumbers ?? [],
    presentationDate: overrides.presentationDate ?? null,
    nowMs: overrides.nowMs ?? 1700000000000,
    uid,
    requestId: overrides.requestId ?? null,
  });

  it('BL alone + LC: at least 9 rules, port of loading MATCH (BUSAN vs KRPUS)', () => {
    const res = buildLcCheck(makeParams({
      lc: { rev: 2, port_of_loading: 'KRPUS', latest_shipment_date: '2026-10-20' },
      self: { fields: { port_of_loading: { value: 'BUSAN' }, on_board_date: { value: '2026-10-15' } } },
      confirmedBlNumbers: ['BL_1'],
    }));

    expect(res.items.length).toBeGreaterThanOrEqual(9);
    const polItem = res.items.find((i) => i.rule === '선적항');
    expect(polItem?.result).toBe('MATCH');
    expect(res.counts.match).toBeGreaterThanOrEqual(1);
    expect(res.counts.candidate + res.counts.unverifiable + res.counts.match).toBe(res.items.length);
  });

  it('shipment date one day late -> CANDIDATE, no max weight -> UNVERIFIABLE', () => {
    const res = buildLcCheck(makeParams({
      lc: { latest_shipment_date: '2026-10-14' },
      self: { fields: { on_board_date: { value: '2026-10-15' } } },
    }));

    expect(res.items.find((i) => i.rule === '선적일')?.result).toBe('CANDIDATE');
    expect(res.items.find((i) => i.rule === '총중량')?.result).toBe('UNVERIFIABLE');
  });

  it('BL + INVOICE + PACKING together: invoice amount and lc number filled', () => {
    const res = buildLcCheck(makeParams({
      lc: { rev: 3, currency: 'USD', amount: '10000', lc_number: 'LC-999' },
      self: { fields: { on_board_date: { value: '2026-10-10' } } },
      others: [
        {
          id: 'inv_1', rev: 1, doc_type: 'INVOICE', confirmed_at: 1000,
          fields: { currency: { value: 'USD' }, total_amount: { value: '9500' }, lc_number: { value: 'LC-999' } },
        },
        {
          id: 'pack_1', rev: 1, doc_type: 'PACKING', confirmed_at: 1000,
          fields: { gross_weight_kg: { value: '500' } },
        },
      ],
      requestId: 'req_123',
    }));

    expect(res.items.find((i) => i.rule === '송장 금액')?.result).toBe('MATCH');
    expect(res.items.find((i) => i.rule === '송장의 신용장 번호')?.result).toBe('MATCH');
    expect(res.doc_refs).toHaveLength(2);
    expect(res.request_id).toBe('req_123');
  });

  it('partial shipment rules: PROHIBITED + 2 BLs -> CANDIDATE, 1 BL -> UNVERIFIABLE, ALLOWED -> no item', () => {
    const resProhibited2 = buildLcCheck(makeParams({
      lc: { partial_shipment: 'PROHIBITED' },
      confirmedBlNumbers: ['BL_1', 'BL_2'],
    }));
    expect(resProhibited2.items.find((i) => i.rule === '분할선적')?.result).toBe('CANDIDATE');

    const resProhibited1 = buildLcCheck(makeParams({
      lc: { partial_shipment: 'PROHIBITED' },
      confirmedBlNumbers: ['BL_1'],
    }));
    expect(resProhibited1.items.find((i) => i.rule === '분할선적')?.result).toBe('UNVERIFIABLE');

    const resAllowed = buildLcCheck(makeParams({
      lc: { partial_shipment: 'ALLOWED' },
      confirmedBlNumbers: ['BL_1', 'BL_2'],
    }));
    expect(resAllowed.items.find((i) => i.rule === '분할선적')).toBeUndefined();
  });

  it('counts sum equals items length, no PASS/합격/적합 words anywhere, no undefined in snapshot', () => {
    const res = buildLcCheck(makeParams({
      lc: { port_of_loading: 'BUSAN' },
      self: { fields: { port_of_loading: { value: 'BUSAN' } } },
      presentationDate: '2026-10-10',
    }));

    expect(res.counts.match + res.counts.candidate + res.counts.unverifiable).toBe(res.items.length);

    const jsonStr = JSON.stringify(res);
    expect(jsonStr).not.toContain('합격');
    expect(jsonStr).not.toContain('적합');
    expect(jsonStr).not.toContain('"PASS"');

    const checkNoUndefined = (obj: any) => {
      for (const [, v] of Object.entries(obj)) {
        expect(v).not.toBeUndefined();
        if (v && typeof v === 'object') checkNoUndefined(v);
      }
    };
    checkNoUndefined(res);
  });

  it('KST midnight boundary: UTC 15:00 sets today_kst to next day, bank_holidays non-array fallback to empty', () => {
    const utc15 = Date.UTC(2026, 9, 10, 15, 0, 0); // 2026-10-10 15:00 UTC -> 2026-10-11 00:00 KST
    const res = buildLcCheck(makeParams({
      lc: { bank_holidays: null },
      self: { fields: { on_board_date: { value: '2026-10-01' } } },
      presentationDate: '2026-10-05',
      nowMs: utc15,
    }));

    const staleItem = res.items.find((i) => i.rule === 'Stale B/L');
    expect(staleItem?.doc_value).toBe('2026-10-11');
  });
});
