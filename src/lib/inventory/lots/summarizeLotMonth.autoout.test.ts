import { describe, it, expect } from 'vitest';
import { summarizeLotMonth, LotMovement } from './summarizeLotMonth';

describe('summarizeLotMonth AUTO_OUT 미확인 수량 집계', () => {
  it('consumes 두 항목(open 3·0) → 3', () => {
    const movements: LotMovement[] = [
      {
        type: 'AUTO_OUT',
        month: '2026-10',
        qty: 5,
        unresolved: true,
        consumes: [
          { lot_id: 'L1', qty: 3, open_qty: 3 },
          { lot_id: 'L2', qty: 2, open_qty: 0 },
        ],
      } as any,
    ];

    const res = summarizeLotMonth({ month: '2026-10', movements });
    expect(res.auto_out_qty).toBe(5);
    expect(res.auto_out_unconfirmed).toBe(3);
  });

  it('모두 0 + unresolved:false → 0', () => {
    const movements: LotMovement[] = [
      {
        type: 'AUTO_OUT',
        month: '2026-10',
        qty: 5,
        unresolved: false,
        consumes: [
          { lot_id: 'L1', qty: 3, open_qty: 0 },
          { lot_id: 'L2', qty: 2, open_qty: 0 },
        ],
      } as any,
    ];

    const res = summarizeLotMonth({ month: '2026-10', movements });
    expect(res.auto_out_qty).toBe(5);
    expect(res.auto_out_unconfirmed).toBe(0);
  });

  it('consumes 없는 옛 모양(최상위 open_qty 4) → 4', () => {
    const movements: LotMovement[] = [
      {
        type: 'AUTO_OUT',
        month: '2026-10',
        qty: 8,
        open_qty: 4,
        unresolved: true,
      },
    ];

    const res = summarizeLotMonth({ month: '2026-10', movements });
    expect(res.auto_out_qty).toBe(8);
    expect(res.auto_out_unconfirmed).toBe(4);
  });

  it('기존 OUT_UNASSIGNED·RETRO_OUT 합계 불변', () => {
    const movements: LotMovement[] = [
      {
        type: 'OUT_UNASSIGNED',
        month: '2026-10',
        qty: 12,
        open_qty: 7,
        unresolved: true,
        inventory_item_id: 'I1',
        item_name: '테스트품목',
        by: 'user-1',
      },
      {
        type: 'RETRO_OUT',
        month: '2026-10',
        qty: 5,
      },
      {
        type: 'AUTO_OUT',
        month: '2026-10',
        qty: 10,
        unresolved: true,
        consumes: [
          { lot_id: 'L1', qty: 6, open_qty: 4 },
          { lot_id: 'L2', qty: 4, open_qty: 1 },
        ],
      } as any,
    ];

    const res = summarizeLotMonth({ month: '2026-10', movements });
    expect(res.unassigned_qty).toBe(12);
    expect(res.unresolved_qty).toBe(7);
    expect(res.retro_qty).toBe(5);
    expect(res.auto_out_qty).toBe(10);
    expect(res.auto_out_unconfirmed).toBe(5);
    expect(res.by_item[0].unassigned_qty).toBe(12);
    expect(res.by_item[0].unresolved_qty).toBe(7);
  });
});
