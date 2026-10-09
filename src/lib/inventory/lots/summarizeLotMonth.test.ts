import { describe, it, expect } from 'vitest';
import { summarizeLotMonth, LotMovement, getKstMonthFromDate } from './summarizeLotMonth';

describe('summarizeLotMonth (LOT-12 월 리포트 집계)', () => {
  it('KST 월 경계 검증: UTC 14:59 vs 15:00', () => {
    // UTC 14:59:59는 KST 23:59:59로 10월
    const utc1459 = '2026-10-31T14:59:59.999Z';
    expect(getKstMonthFromDate(utc1459)).toBe('2026-10');

    // UTC 15:00:00은 KST 00:00:00으로 11월
    const utc1500 = '2026-10-31T15:00:00.000Z';
    expect(getKstMonthFromDate(utc1500)).toBe('2026-11');
  });

  it('기록이 없을 때 0 표 반환', () => {
    const res = summarizeLotMonth({ month: '2026-10', movements: [] });
    expect(res).toEqual({
      month: '2026-10',
      lot_out_qty: 0,
      assigned_qty: 0,
      unassigned_qty: 0,
      ratio: 0,
      unresolved_qty: 0,
      retro_qty: 0,
      unknown_closed_qty: 0,
      auto_out_qty: 0,
      auto_out_unconfirmed: 0,
      by_item: [],
      by_user: [],
      prev_month_ratio: 0,
    });
  });

  it('LotMovements 목록 정상 집계: OUT, OUT_UNASSIGNED, RETRO, UNKNOWN, AUTO', () => {
    const movements: LotMovement[] = [
      // 10월 지정 출하 20개
      { type: 'OUT', qty: 20, at: '2026-10-05T00:00:00Z' },
      // 10월 미지정 출하 10개 (미해결 10개)
      { type: 'OUT_UNASSIGNED', qty: 10, open_qty: 10, unresolved: true, inventory_item_id: 'item-1', item_name: '사과', by: 'user-1', by_name: '홍길동', at: '2026-10-06T00:00:00Z' },
      // 10월 사후 배정 5개
      { type: 'RETRO_OUT', qty: 5, at: '2026-10-07T00:00:00Z' },
      // 10월 미지정 종결 2개
      { type: 'UNKNOWN_CLOSE', qty: 2, at: '2026-10-08T00:00:00Z' },
      // 10월 자동 차감 8개 (미확인 4개)
      { type: 'AUTO_OUT', qty: 8, open_qty: 4, unresolved: true, at: '2026-10-09T00:00:00Z' },
      // 11월 데이터 (제외되어야 함)
      { type: 'OUT', qty: 100, at: '2026-11-01T00:00:00Z' },
    ];

    const res = summarizeLotMonth({
      month: '2026-10',
      movements,
      prevStats: { lot_out_qty: 100, unassigned_qty: 15 },
    });

    expect(res.assigned_qty).toBe(20);
    expect(res.unassigned_qty).toBe(10);
    expect(res.lot_out_qty).toBe(30);
    expect(res.ratio).toBeCloseTo(0.3333, 3);
    expect(res.unresolved_qty).toBe(10);
    expect(res.retro_qty).toBe(5);
    expect(res.unknown_closed_qty).toBe(2);
    expect(res.auto_out_qty).toBe(8);
    expect(res.auto_out_unconfirmed).toBe(4);
    expect(res.prev_month_ratio).toBe(0.15);

    expect(res.by_item).toHaveLength(1);
    expect(res.by_item[0].item_id).toBe('item-1');
    expect(res.by_item[0].unassigned_qty).toBe(10);

    expect(res.by_user).toHaveLength(1);
    expect(res.by_user[0].user_id).toBe('user-1');
    expect(res.by_user[0].unassigned_qty).toBe(10);
  });

  it('경계 시각(UTC 14:59/15:00) movements의 올바른 월 포함 검증', () => {
    const movements: LotMovement[] = [
      // 10월 마지막 1ms (UTC 14:59:59.999Z) -> 10월
      { type: 'OUT', qty: 5, at: '2026-10-31T14:59:59.999Z' },
      // 11월 첫 1ms (UTC 15:00:00.000Z) -> 11월
      { type: 'OUT', qty: 7, at: '2026-10-31T15:00:00.000Z' },
    ];

    const octRes = summarizeLotMonth({ month: '2026-10', movements });
    expect(octRes.assigned_qty).toBe(5);

    const novRes = summarizeLotMonth({ month: '2026-11', movements });
    expect(novRes.assigned_qty).toBe(7);
  });
});
