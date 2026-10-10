import { describe, it, expect } from 'vitest';
import { splitLotPlanForUpdates } from './lotShipmentSplit';

describe('splitLotPlanForUpdates - per-line lot preference', () => {
  it('L4a 재검증 사례: 3줄(L1:5 / 없음 / L1:1)에서 3번 줄에 L1:1이 들어가고 2번 줄은 미지정', () => {
    const plan = {
      consumes: [{ lot_id: 'L1', qty: 6 }],
      unassigned_qty: 1,
    };

    const updates = [
      { qty: 5, lots: [{ lot_id: 'L1', qty: 5 }] },
      { qty: 1 },
      { qty: 1, lots: [{ lot_id: 'L1', qty: 1 }] },
    ];

    const result = splitLotPlanForUpdates(plan, updates);

    expect(result).toHaveLength(3);

    // 1번 줄: L1: 5 배정, unassigned: 0
    expect(result[0].consumes).toEqual([{ lot_id: 'L1', qty: 5 }]);
    expect(result[0].unassigned_qty).toBe(0);

    // 2번 줄: 요청 없음 -> 남는 분 없음 -> unassigned: 1
    expect(result[1].consumes).toEqual([]);
    expect(result[1].unassigned_qty).toBe(1);

    // 3번 줄: 요청 L1: 1 배정 -> unassigned: 0
    expect(result[2].consumes).toEqual([{ lot_id: 'L1', qty: 1 }]);
    expect(result[2].unassigned_qty).toBe(0);

    // 합계 보존 불변식 검증
    const totalConsumes = result.flatMap((r) => r.consumes).reduce((s, c) => s + c.qty, 0);
    expect(totalConsumes).toBe(6);
    const totalUnassigned = result.reduce((s, r) => s + r.unassigned_qty, 0);
    expect(totalUnassigned).toBe(1);
  });

  it('요청 후 남는 합산분은 줄 순서대로 빈 자리에 채워진다', () => {
    const plan = {
      consumes: [{ lot_id: 'L1', qty: 10 }],
      unassigned_qty: 0,
    };

    const updates = [
      { qty: 4, lots: [{ lot_id: 'L1', qty: 2 }] }, // 2개만 명시 요청, 2개 빈자리
      { qty: 5 },                                    // 요청 없음
      { qty: 1, lots: [{ lot_id: 'L1', qty: 1 }] }, // 1개 명시 요청
    ];

    const result = splitLotPlanForUpdates(plan, updates);

    // 1단계: 줄1에 2개, 줄3에 1개 배정 -> 남은 L1 = 10 - 3 = 7개
    // 2단계: 줄1 빈자리 2개 채움 -> 남은 L1 = 5개
    //        줄2 빈자리 5개 채움 -> 남은 L1 = 0개
    //        줄3 빈자리 0개

    expect(result[0].consumes).toEqual([{ lot_id: 'L1', qty: 4 }]);
    expect(result[0].unassigned_qty).toBe(0);

    expect(result[1].consumes).toEqual([{ lot_id: 'L1', qty: 5 }]);
    expect(result[1].unassigned_qty).toBe(0);

    expect(result[2].consumes).toEqual([{ lot_id: 'L1', qty: 1 }]);
    expect(result[2].unassigned_qty).toBe(0);
  });

  it('plan이 없는 경우 모든 줄이 unassigned 처리된다', () => {
    const updates = [{ qty: 3 }, { qty: 2 }];
    const result = splitLotPlanForUpdates(null, updates);
    expect(result).toEqual([
      { consumes: [], unassigned_qty: 3 },
      { consumes: [], unassigned_qty: 2 },
    ]);
  });
});
