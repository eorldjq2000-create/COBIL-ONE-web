import { describe, it, expect } from 'vitest';
import { resolveLotWrite } from './lotGuard';

describe('lotGuard auto deduction open_qty fix', () => {
  const nowMs = 1760000000000;

  it('비식품 자동 차감 1건 (LOT A 잔량 10 중 3 차감) -> open_qty === 3 (잔량 7 아님)', () => {
    const item = {
      quantity: 10,
      lot_assigned_qty: 10,
      is_food: false,
    };
    const lotA = {
      id: 'LOT-A',
      lot_number: 'LOT-A-NUM',
      lot_scheme: 'V2',
      lot_remaining_qty: 10,
      hold_qty: 0,
      expiration_date: '2026-12-31',
    };

    // nextQty=7 -> 3 차감 필요
    const res = resolveLotWrite({
      item,
      nextQty: 7,
      lotPurpose: 'TRANSFER_OUT',
      lotCtx: { lots: [lotA] },
      nowMs,
    });

    const autoMv = res.movements.find(m => m.type === 'AUTO_OUT');
    expect(autoMv).toBeDefined();
    expect(autoMv.consumes).toHaveLength(1);
    expect(autoMv.consumes[0].lot_id).toBe('LOT-A');
    expect(autoMv.consumes[0].qty).toBe(3);
    expect(autoMv.consumes[0].open_qty).toBe(3);
    expect(autoMv.consumes[0].open_qty).not.toBe(7);
  });

  it('두 LOT에 걸쳐 차감 -> 항목마다 open_qty === qty, qty 합 = 항목 합', () => {
    const item = {
      quantity: 16,
      lot_assigned_qty: 16,
      is_food: false,
    };
    const lot1 = {
      id: 'LOT-1',
      lot_number: 'NUM-1',
      lot_scheme: 'V2',
      lot_remaining_qty: 6,
      hold_qty: 0,
      expiration_date: '2026-12-31', // 더 늦은 기한 우선
    };
    const lot2 = {
      id: 'LOT-2',
      lot_number: 'NUM-2',
      lot_scheme: 'V2',
      lot_remaining_qty: 10,
      hold_qty: 0,
      expiration_date: '2026-11-30',
    };

    // nextQty=6 -> 10 차감 필요 (LOT-1에서 6, LOT-2에서 4)
    const res = resolveLotWrite({
      item,
      nextQty: 6,
      lotPurpose: 'TRANSFER_OUT',
      lotCtx: { lots: [lot1, lot2] },
      nowMs,
    });

    const autoMv = res.movements.find(m => m.type === 'AUTO_OUT');
    expect(autoMv).toBeDefined();
    expect(autoMv.consumes).toHaveLength(2);

    expect(autoMv.consumes[0].lot_id).toBe('LOT-1');
    expect(autoMv.consumes[0].qty).toBe(6);
    expect(autoMv.consumes[0].open_qty).toBe(6);

    expect(autoMv.consumes[1].lot_id).toBe('LOT-2');
    expect(autoMv.consumes[1].qty).toBe(4);
    expect(autoMv.consumes[1].open_qty).toBe(4);

    const sumQty = autoMv.consumes.reduce((acc: number, c: any) => acc + c.qty, 0);
    expect(autoMv.qty).toBe(sumQty);
    expect(autoMv.qty).toBe(10);
  });
});
