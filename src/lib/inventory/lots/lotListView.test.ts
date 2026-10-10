import { describe, it, expect } from 'vitest';
import {
  toMs,
  daysLeft,
  lotStatusOf,
  buildItemRow,
  matchesFilter,
  isLotFilter,
  LotFilter,
} from './lotListView';

describe('lotListView', () => {
  it('toMs 5가지 형태 + 쓰레기 문자열·undefined -> null', () => {
    expect(toMs(1700000000000)).toBe(1700000000000);
    expect(toMs(new Date('2026-10-10T00:00:00Z'))).toBe(Date.parse('2026-10-10T00:00:00Z'));
    expect(toMs({ toMillis: () => 1700000000123 })).toBe(1700000000123);
    expect(toMs({ seconds: 1700000000, nanoseconds: 500000000 })).toBe(1700000000500);
    expect(toMs({ _seconds: 1700000000, _nanoseconds: 200000000 })).toBe(1700000000200);
    expect(toMs('2026-10-10T00:00:00Z')).toBe(Date.parse('2026-10-10T00:00:00Z'));

    expect(toMs('invalid-date')).toBe(null);
    expect(toMs(undefined)).toBe(null);
    expect(toMs(null)).toBe(null);
  });

  it('lotStatusOf 판정 우선순위 및 식품 여부 검사', () => {
    const nowMs = Date.parse('2026-10-10T00:00:00Z'); // 2026-10-10 KST
    // 1) 어제 기한 -> 만료
    expect(lotStatusOf({ expiration_date: '2026-10-09' }, nowMs).status).toBe('EXPIRED');
    // 2) 오늘 기한 -> 유효
    expect(lotStatusOf({ expiration_date: '2026-10-10' }, nowMs).status).toBe('OK');
    // 3) 내일 기한 -> 유효
    expect(lotStatusOf({ expiration_date: '2026-10-11' }, nowMs).status).toBe('OK');
    // 4) 기한 없음 비식품 -> OK
    expect(lotStatusOf({ expiration_date: null, is_food: false }, nowMs).status).toBe('OK');
    // 5) 기한 없음 식품 -> EXPIRED
    expect(lotStatusOf({ expiration_date: null, is_food: true }, nowMs).status).toBe('EXPIRED');
    // 6) PENDING_INSPECTION -> INSPECTION
    expect(lotStatusOf({ expiration_date: '2026-10-12', quality_status: 'PENDING_INSPECTION' }, nowMs).status).toBe('INSPECTION');
    // 7) hold_qty 1 -> HELD
    expect(lotStatusOf({ expiration_date: '2026-10-12', hold_qty: 1 }, nowMs).status).toBe('HELD');
    // 8) 만료 + 보류 -> EXPIRED 우선
    expect(lotStatusOf({ expiration_date: '2026-10-09', hold_qty: 5 }, nowMs).status).toBe('EXPIRED');
  });

  it('KST 경계: 14:59:59Z 유효, 15:00:00Z 만료', () => {
    const tBefore = Date.parse('2026-10-10T14:59:59Z');
    const tAfter = Date.parse('2026-10-10T15:00:00Z');
    const lot = { expiration_date: '2026-10-10' };

    expect(lotStatusOf(lot, tBefore).status).toBe('OK');
    expect(lotStatusOf(lot, tAfter).status).toBe('EXPIRED');
  });

  it('daysLeft: 당일 0, 어제 -1, 내일 1', () => {
    const nowMs = Date.parse('2026-10-10T00:00:00Z');
    expect(daysLeft('2026-10-10', nowMs)).toBe(0);
    expect(daysLeft('2026-10-09', nowMs)).toBe(-1);
    expect(daysLeft('2026-10-11', nowMs)).toBe(1);
    expect(daysLeft(null, nowMs)).toBe(null);
  });

  it('buildItemRow: LOT 잔량 합산 및 불일치, lotsTruncated 처리', () => {
    const nowMs = Date.parse('2026-10-10T00:00:00Z');
    const item = { item_name: '상품A', quantity: 100, lot_assigned_qty: 80, is_food: true, lot_legacy_open: 1 };
    const openLots = [
      { id: 'L1', lot_scheme: 'V2', lot_remaining_qty: 50, expiration_date: '2026-10-20' },
      { id: 'L2', lot_scheme: 'V2', lot_remaining_qty: 30, expiration_date: '2026-10-20' },
    ];
    const legacyLots = [{ id: 'LEG1', lot_number: 'OLD-1', quantity: 10, expiration_date: '2025-01-01' }];

    const { row, legacy } = buildItemRow({
      itemId: 'ITEM1', item, warehouseId: 'WH1', openLots, legacyLots, autoOutPending: 2, lotsTruncated: false, nowMs,
    });
    expect(row.assigned).toBe(80);
    expect(row.unassigned).toBe(20);
    expect(row.unconfirmed_food).toBe(20);
    expect(row.counter_mismatch).toBe(false);
    expect(row.auto_out_pending).toBe(2);
    expect(legacy).toHaveLength(1);
    expect(legacy[0].lot_number).toBe('OLD-1');

    // 합계 불일치 (Σ가 80이 아님)
    const mismatchRes = buildItemRow({
      itemId: 'ITEM1', item: { ...item, lot_assigned_qty: 79 }, warehouseId: 'WH1',
      openLots, legacyLots: [], autoOutPending: 0, lotsTruncated: false, nowMs,
    });
    expect(mismatchRes.row.counter_mismatch).toBe(true);

    // lotsTruncated=true 면 Σ 달라도 플래그 없으면 false
    const truncRes = buildItemRow({
      itemId: 'ITEM1', item: { ...item, lot_assigned_qty: 79, lot_counter_mismatch: false }, warehouseId: 'WH1',
      openLots, legacyLots: [], autoOutPending: 0, lotsTruncated: true, nowMs,
    });
    expect(truncRes.row.counter_mismatch).toBe(false);
  });

  it('matchesFilter: 6종 필터 및 expiring30 경계', () => {
    const nowMs = Date.parse('2026-10-10T00:00:00Z'); // 2026-10-10 KST
    expect(isLotFilter('all')).toBe(true);
    expect(isLotFilter('INVALID')).toBe(false);

    const baseRow = {
      item_id: 'I1', is_food: true, unconfirmed_food: 5, legacy_open: 2,
      lots: [
        { lot_id: 'L_today', expiration_date: '2026-10-10', flags: { expired: false, held: false, inspection: false } },
        { lot_id: 'L_30d', expiration_date: '2026-11-09', flags: { expired: false, held: false, inspection: false } },
        { lot_id: 'L_31d', expiration_date: '2026-11-10', flags: { expired: false, held: false, inspection: false } },
        { lot_id: 'L_exp', expiration_date: '2026-10-09', flags: { expired: true, held: false, inspection: false } },
        { lot_id: 'L_held', expiration_date: '2026-12-01', flags: { expired: false, held: true, inspection: false } },
      ],
    };

    // 1) all
    expect(matchesFilter(baseRow, 'all', nowMs)?.lots).toHaveLength(5);
    // 2) expiring30: 오늘(10-10)과 30일뒤(11-09) 포함, 31일뒤(11-10) 제외, 어제(10-09) 제외
    const exp30 = matchesFilter(baseRow, 'expiring30', nowMs);
    expect(exp30?.lots.map((l: any) => l.lot_id)).toEqual(['L_today', 'L_30d']);
    // 3) expired
    expect(matchesFilter(baseRow, 'expired', nowMs)?.lots.map((l: any) => l.lot_id)).toEqual(['L_exp']);
    // 4) held
    expect(matchesFilter(baseRow, 'held', nowMs)?.lots.map((l: any) => l.lot_id)).toEqual(['L_held']);
    // 5) legacy
    expect(matchesFilter(baseRow, 'legacy', nowMs)).not.toBe(null);
    expect(matchesFilter({ ...baseRow, legacy_open: 0 }, 'legacy', nowMs)).toBe(null);
    // 6) food_unconfirmed
    expect(matchesFilter(baseRow, 'food_unconfirmed', nowMs)).not.toBe(null);
    expect(matchesFilter({ ...baseRow, unconfirmed_food: 0 }, 'food_unconfirmed', nowMs)).toBe(null);
  });
});
