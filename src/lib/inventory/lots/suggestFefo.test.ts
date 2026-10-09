import { describe, it, expect } from 'vitest';
import { suggestFefo, LotCandidate } from './suggestFefo';

describe('suggestFefo (LOT-5 출고 추천)', () => {
  const baseNow = '2026-10-10';

  it('기한 빠른 순 추천 및 부족분(shortage) 계산', () => {
    const lots: LotCandidate[] = [
      { id: '1', lot_number: 'L-LATER', lot_remaining_qty: 10, expiration_date: '2026-12-01' },
      { id: '2', lot_number: 'L-EARLIER', lot_remaining_qty: 5, expiration_date: '2026-11-01' },
    ];
    const res = suggestFefo(lots, 8, baseNow);
    expect(res.picks).toHaveLength(2);
    expect(res.picks[0].lot_number).toBe('L-EARLIER');
    expect(res.picks[0].qty).toBe(5);
    expect(res.picks[1].lot_number).toBe('L-LATER');
    expect(res.picks[1].qty).toBe(3);
    expect(res.shortage).toBe(0);

    const resShort = suggestFefo(lots, 20, baseNow);
    expect(resShort.picks).toHaveLength(2);
    expect(resShort.shortage).toBe(5);
  });

  it('기한 없는 LOT은 맨 뒤로 정렬', () => {
    const lots: LotCandidate[] = [
      { id: '1', lot_number: 'L-NO-EXP', lot_remaining_qty: 10, expiration_date: null },
      { id: '2', lot_number: 'L-EXP', lot_remaining_qty: 10, expiration_date: '2026-12-31' },
    ];
    const res = suggestFefo(lots, 15, baseNow, { is_food: false });
    expect(res.picks).toHaveLength(2);
    expect(res.picks[0].lot_number).toBe('L-EXP');
    expect(res.picks[0].qty).toBe(10);
    expect(res.picks[1].lot_number).toBe('L-NO-EXP');
    expect(res.picks[1].qty).toBe(5);
  });

  it('같은 기한인 경우 입고순 -> 번호순 정렬', () => {
    const lots: LotCandidate[] = [
      { id: '1', lot_number: 'L-SECOND', lot_remaining_qty: 5, expiration_date: '2026-11-15', inbound_date: '2026-10-02' },
      { id: '2', lot_number: 'L-FIRST', lot_remaining_qty: 5, expiration_date: '2026-11-15', inbound_date: '2026-10-01' },
    ];
    const res = suggestFefo(lots, 7, baseNow);
    expect(res.picks[0].lot_number).toBe('L-FIRST');
    expect(res.picks[0].qty).toBe(5);
    expect(res.picks[1].lot_number).toBe('L-SECOND');
    expect(res.picks[1].qty).toBe(2);
  });

  it('보류, 검사 대기, 만료 제외 (이유 reason 포함)', () => {
    const lots: LotCandidate[] = [
      { id: '1', lot_number: 'L-HELD', lot_remaining_qty: 10, quality_status: 'HELD', expiration_date: '2026-11-01' },
      { id: '2', lot_number: 'L-INSPECT', lot_remaining_qty: 10, quality_status: 'PENDING_INSPECTION', expiration_date: '2026-11-01' },
      { id: '3', lot_number: 'L-EXPIRED', lot_remaining_qty: 10, expiration_date: '2026-10-01' },
      { id: '4', lot_number: 'L-NORMAL', lot_remaining_qty: 10, expiration_date: '2026-11-01' },
    ];
    const res = suggestFefo(lots, 10, baseNow);
    expect(res.picks).toHaveLength(1);
    expect(res.picks[0].lot_number).toBe('L-NORMAL');

    expect(res.blocked_lots).toEqual(
      expect.arrayContaining([
        { lot_number: 'L-HELD', reason: 'HELD' },
        { lot_number: 'L-INSPECT', reason: 'INSPECTION' },
        { lot_number: 'L-EXPIRED', reason: 'EXPIRED' },
      ])
    );
  });

  it('부분 보류 LOT은 가용분(잔량 - 보류)까지만 추천', () => {
    const lots: LotCandidate[] = [
      { id: '1', lot_number: 'L-PARTIAL', lot_remaining_qty: 10, hold_qty: 4, expiration_date: '2026-11-01' },
    ];
    const res = suggestFefo(lots, 10, baseNow);
    expect(res.picks).toHaveLength(1);
    expect(res.picks[0].qty).toBe(6); // 10 - 4 = 6
    expect(res.shortage).toBe(4);
  });

  it('식품 품목: unassigned_sellable = false 및 기한 없는 LOT은 EXPIRED 처리', () => {
    const lots: LotCandidate[] = [
      { id: '1', lot_number: 'L-NO-DATE', lot_remaining_qty: 5, expiration_date: '' },
      { id: '2', lot_number: 'L-VALID', lot_remaining_qty: 5, expiration_date: '2026-11-01' },
    ];
    const res = suggestFefo(lots, 10, baseNow, { is_food: true, unassigned_pool: 20 });
    expect(res.unassigned_sellable).toBe(false);
    expect(res.picks).toHaveLength(1);
    expect(res.picks[0].lot_number).toBe('L-VALID');
    expect(res.blocked_lots).toEqual(
      expect.arrayContaining([{ lot_number: 'L-NO-DATE', reason: 'EXPIRED' }])
    );
  });
});
