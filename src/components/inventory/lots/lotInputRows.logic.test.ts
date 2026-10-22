import { describe, it, expect } from 'vitest';
import {
  MAX_LOT_ROWS, LotRow, validateLotRows, canAddRow, newRow, sumQty,
  buildLotsField, mapLotErrorCode, lotFlagsFromDoc, resolveLotFlags,
  lotsPayloadForItem, unassignedNotice,
} from './lotInputRows.logic';
import koLocale from '@/locales/ko.json';

describe('lotInputRows.logic', () => {
  const fixedNow = new Date('2026-10-22T10:00:00+09:00').getTime();

  it('verifies MAX_LOT_ROWS and canAddRow boundary', () => {
    expect(MAX_LOT_ROWS).toBe(200);
    const r199 = Array.from({ length: 199 }, (_, i) => newRow(String(i)));
    expect(canAddRow(r199, 'NORMAL')).toBe(true);
    expect(canAddRow([...r199, newRow('200')], 'NORMAL')).toBe(false);
    expect(canAddRow(r199, 'UNASSIGNED')).toBe(false);
  });

  it('validates normal row and sum matching (119/120/121)', () => {
    const row: LotRow = { key: '1', lotNumber: 'A-1', expiry: '2026-12-31', mfg: '', qty: '120' };
    const okRes = validateLotRows([row], 120, { isFood: false, nowMs: fixedNow, mode: 'NORMAL' });
    expect(okRes).toEqual({ ok: true, lots: [{ lot_number: 'A-1', qty: 120, expiration_date: '2026-12-31' }] });
    expect(buildLotsField(okRes)).toEqual(okRes.ok ? okRes.lots : undefined);

    const r119 = validateLotRows([{ ...row, qty: '119' }], 120, { isFood: false, nowMs: fixedNow, mode: 'NORMAL' });
    const r121 = validateLotRows([{ ...row, qty: '121' }], 120, { isFood: false, nowMs: fixedNow, mode: 'NORMAL' });
    expect(r119.ok ? false : r119.sumError).toBe('LOT_QTY_MISMATCH');
    expect(r121.ok ? false : r121.sumError).toBe('LOT_QTY_MISMATCH');
  });

  it('validates quantity variations and trims space', () => {
    for (const q of ['', '0', '-1', '1.5', '１２', '1e2', '9999999999999999999']) {
      const res = validateLotRows([{ key: '1', lotNumber: 'A', expiry: '', mfg: '', qty: q }], 10, { isFood: false, nowMs: fixedNow, mode: 'NORMAL' });
      expect(res.ok ? null : res.rowErrors[0]?.code).toBe('LOT_QTY_INVALID');
    }
    const trimRes = validateLotRows([{ key: '1', lotNumber: 'A', expiry: '', mfg: '', qty: ' 3 ' }], 3, { isFood: false, nowMs: fixedNow, mode: 'NORMAL' });
    expect(trimRes.ok && trimRes.lots[0].qty).toBe(3);
  });

  it('validates lot number variations (empty, invalid, duplicate, case)', () => {
    const emptyNum = validateLotRows([{ key: '1', lotNumber: '', expiry: '', mfg: '', qty: '1' }], 1, { isFood: false, nowMs: fixedNow, mode: 'NORMAL' });
    expect(emptyNum.ok && 'lot_number' in emptyNum.lots[0]).toBe(false);

    for (const num of ['a b', '한글', 'A'.repeat(41), 'a/b']) {
      const res = validateLotRows([{ key: '1', lotNumber: num, expiry: '', mfg: '', qty: '1' }], 1, { isFood: false, nowMs: fixedNow, mode: 'NORMAL' });
      expect(res.ok ? null : res.rowErrors[0]?.code).toBe('LOT_NUMBER_INVALID');
    }
    const dupRes = validateLotRows([
      { key: '1', lotNumber: 'A1', expiry: '', mfg: '', qty: '1' },
      { key: '2', lotNumber: 'A1', expiry: '', mfg: '', qty: '1' },
    ], 2, { isFood: false, nowMs: fixedNow, mode: 'NORMAL' });
    expect(dupRes.ok ? null : dupRes.rowErrors[0]?.code).toBe('LOT_NUMBER_DUP');

    const caseRes = validateLotRows([
      { key: '1', lotNumber: 'a1', expiry: '', mfg: '', qty: '1' },
      { key: '2', lotNumber: 'A1', expiry: '', mfg: '', qty: '1' },
    ], 2, { isFood: false, nowMs: fixedNow, mode: 'NORMAL' });
    expect(caseRes.ok).toBe(true);
  });

  it('validates date rules: food requirement, format, expiry boundary, and mfg order', () => {
    const kstBeforeMid = new Date('2026-10-22T23:59:59+09:00').getTime();
    const kstAfterMid = new Date('2026-10-23T00:00:01+09:00').getTime();

    const noExpFood = validateLotRows([{ key: '1', lotNumber: '', expiry: '', mfg: '', qty: '1' }], 1, { isFood: true, nowMs: kstBeforeMid, mode: 'NORMAL' });
    expect(noExpFood.ok ? null : noExpFood.rowErrors[0]?.code).toBe('FOOD_EXPIRY_REQUIRED');
    const noExpNonFood = validateLotRows([{ key: '1', lotNumber: '', expiry: '', mfg: '', qty: '1' }], 1, { isFood: false, nowMs: kstBeforeMid, mode: 'NORMAL' });
    expect(noExpNonFood.ok).toBe(true);

    for (const d of ['2026-02-30', '2026/12/31', '26-12-31']) {
      const res = validateLotRows([{ key: '1', lotNumber: '', expiry: d, mfg: '', qty: '1' }], 1, { isFood: true, nowMs: kstBeforeMid, mode: 'NORMAL' });
      expect(res.ok ? null : res.rowErrors[0]?.code).toBe('LOT_DATE_FORMAT_INVALID');
    }

    const sameDay = validateLotRows([{ key: '1', lotNumber: '', expiry: '2026-10-22', mfg: '', qty: '1' }], 1, { isFood: true, nowMs: kstBeforeMid, mode: 'NORMAL' });
    expect(sameDay.ok).toBe(true);
    const pastDay = validateLotRows([{ key: '1', lotNumber: '', expiry: '2026-10-21', mfg: '', qty: '1' }], 1, { isFood: true, nowMs: kstBeforeMid, mode: 'NORMAL' });
    expect(pastDay.ok ? null : pastDay.rowErrors[0]?.code).toBe('LOT_EXPIRED_ON_INBOUND');

    const pastAfterMid = validateLotRows([{ key: '1', lotNumber: '', expiry: '2026-10-22', mfg: '', qty: '1' }], 1, { isFood: true, nowMs: kstAfterMid, mode: 'NORMAL' });
    expect(pastAfterMid.ok ? null : pastAfterMid.rowErrors[0]?.code).toBe('LOT_EXPIRED_ON_INBOUND');
    const sameAfterMid = validateLotRows([{ key: '1', lotNumber: '', expiry: '2026-10-23', mfg: '', qty: '1' }], 1, { isFood: true, nowMs: kstAfterMid, mode: 'NORMAL' });
    expect(sameAfterMid.ok).toBe(true);

    const mfgAfter = validateLotRows([{ key: '1', lotNumber: '', expiry: '2026-10-25', mfg: '2026-10-26', qty: '1' }], 1, { isFood: true, nowMs: kstBeforeMid, mode: 'NORMAL' });
    expect(mfgAfter.ok ? null : mfgAfter.rowErrors[0]?.code).toBe('LOT_MFG_DATE_AFTER_EXPIRY');
  });

  it('validates UNASSIGNED mode and buildLotsField', () => {
    const foodUn = validateLotRows([], 10, { isFood: true, nowMs: fixedNow, mode: 'UNASSIGNED' });
    expect(foodUn).toEqual({ ok: true, lots: [], notice: 'FOOD_UNCONFIRMED' });
    expect(buildLotsField(foodUn)).toBeUndefined();

    const nonFoodUn = validateLotRows([], 10, { isFood: false, nowMs: fixedNow, mode: 'UNASSIGNED' });
    expect(nonFoodUn).toEqual({ ok: true, lots: [] });
    expect(buildLotsField(nonFoodUn)).toBeUndefined();
  });

  it('maps all 15 error codes to lotIn_err_* present in ko.json', () => {
    const codes = [
      'FOOD_EXPIRY_REQUIRED', 'LOT_EXPIRED_ON_INBOUND', 'LOT_NUMBER_DUP', 'LOT_NUMBER_INVALID',
      'LOT_QTY_INVALID', 'LOT_QTY_MISMATCH', 'LOT_MFG_DATE_AFTER_EXPIRY', 'LOT_DATE_FORMAT_INVALID',
      'LOT_LINE_INVALID', 'LOT_NOT_TRACKED', 'QMS_LOT_SINGLE', 'LOT_EXPIRY_MISMATCH',
      'LOT_COUNTER_MISMATCH', 'LOT_OPEN_LIMIT', 'LOT_FIELD_MISMATCH',
    ];
    for (const c of codes) {
      const k = mapLotErrorCode(c);
      expect(k).toBe(`lotIn_err_${c.toLowerCase()}`);
      expect((koLocale as unknown as Record<string, string>)[k]).toBeDefined();
    }
    expect(mapLotErrorCode('UNKNOWN')).toBe('lotIn_err_unknown');
    expect(mapLotErrorCode(undefined)).toBe('lotIn_err_unknown');
    expect(mapLotErrorCode('')).toBe('lotIn_err_unknown');
    expect((koLocale as unknown as Record<string, string>)['lotIn_err_unknown']).toBeDefined();
  });

  it('extracts lot flags from doc / Item accurately', () => {
    expect(lotFlagsFromDoc(null)).toEqual({ tracked: null, isFood: false });
    expect(lotFlagsFromDoc(undefined)).toEqual({ tracked: null, isFood: false });
    expect(lotFlagsFromDoc({})).toEqual({ tracked: false, isFood: false });
    expect(lotFlagsFromDoc({ lot_tracked: true })).toEqual({ tracked: true, isFood: false });
    expect(lotFlagsFromDoc({ is_food: true })).toEqual({ tracked: true, isFood: true });
    expect(lotFlagsFromDoc({ lot_assigned_qty: 3 })).toEqual({ tracked: true, isFood: false });
    expect(lotFlagsFromDoc({ lot_counter_mismatch: true })).toEqual({ tracked: true, isFood: false });
    expect(lotFlagsFromDoc({ lot_tracked: 'true' })).toEqual({ tracked: false, isFood: false });
    expect(lotFlagsFromDoc({ lot_tracked: 1 })).toEqual({ tracked: false, isFood: false });
  });

  it('resolves lot flags with error resilience and dedup', async () => {
    let callCount = 0;
    const readDoc = async (id: string) => {
      callCount++;
      if (id === 'ok') return { lot_tracked: true };
      if (id === 'food') return { is_food: true };
      if (id === 'throw') throw new Error('Permission denied');
      return null;
    };
    const res = await resolveLotFlags(['ok', 'food', 'none', 'throw', 'ok'], readDoc);
    expect(callCount).toBe(4);
    expect(res['ok']).toEqual({ tracked: true, isFood: false });
    expect(res['food']).toEqual({ tracked: true, isFood: true });
    expect(res['none']).toEqual({ tracked: null, isFood: false });
    expect(res['throw']).toEqual({ tracked: null, isFood: false });
    expect(await resolveLotFlags([], readDoc)).toEqual({});
  });

  it('attaches lots payload only to ok items preserving immutability', () => {
    const items = [{ item_id: '1', n: 'A' }, { item_id: '2', n: 'B' }, { item_id: '1', n: 'A2' }];
    const state = {
      '1': { ok: true as const, lots: [{ lot_number: 'L1', qty: 5 }] },
      '2': { ok: false as const, rowErrors: [] },
    };
    const payload = lotsPayloadForItem(items, state);
    expect(payload[0].lots).toEqual([{ lot_number: 'L1', qty: 5 }]);
    expect(payload[1]).toBe(items[1]);
    expect(payload[2].lots).toEqual([{ lot_number: 'L1', qty: 5 }]);
  });

  it('formats unassigned notices correctly with deduplication', () => {
    const names = { '1': '사과', '2': '배', '3': '포도', '4': '딸기' };
    expect(unassignedNotice([], names)).toBeNull();
    expect(unassignedNotice(['1'], names)).toEqual({ count: 1, names: ['사과'], extra: 0 });
    expect(unassignedNotice(['1', '2', '3'], names)).toEqual({ count: 3, names: ['사과', '배', '포도'], extra: 0 });
    expect(unassignedNotice(['1', '2', '3', '4'], names)).toEqual({ count: 4, names: ['사과', '배', '포도'], extra: 1 });
    expect(unassignedNotice(['1', 'raw', '1'], names)).toEqual({ count: 2, names: ['사과', 'raw'], extra: 0 });
  });

  it('handles sumQty helper properly', () => {
    expect(sumQty([{ ...newRow('1'), qty: '10' }, { ...newRow('2'), qty: '20' }, { ...newRow('3'), qty: 'x' }])).toBe(30);
  });
});
