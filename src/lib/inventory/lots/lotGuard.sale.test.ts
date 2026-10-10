import { describe, it, expect } from 'vitest';
import { resolveLotWrite } from './lotGuard';

describe('lotGuard.sale — SALE 목적 OUT_UNASSIGNED 생성 검증', () => {
  const baseItem = { id: 'IT-1', quantity: 100, lot_assigned_qty: 30, lot_tracked: true, is_food: false };
  const baseLot = { id: 'L1', lot_number: 'LOT-1', lot_scheme: 'V2', lot_remaining_qty: 30, hold_qty: 0, expiration_date: '2026-12-31' };
  const ctx = { lots: [baseLot] };
  const nowMs = Date.UTC(2026, 9, 10, 0, 0, 0);

  it('SALE d > Σconsumes 면 OUT_UNASSIGNED 이동 기록을 남긴다', () => {
    // prevQty=100, nextQty=80 => d=20. consumes 10개, 미지정 10개.
    const res = resolveLotWrite({
      item: baseItem,
      prevQty: 100,
      nextQty: 80,
      lotPurpose: 'SALE',
      lotPlan: { consumes: [{ lot_id: 'L1', qty: 10 }] },
      lotCtx: ctx,
      nowMs,
    });

    const unassigned = res.movements.find((m: any) => m.type === 'OUT_UNASSIGNED');
    expect(unassigned).toBeDefined();
    expect(unassigned).toMatchObject({
      type: 'OUT_UNASSIGNED',
      qty: 10,
      open_qty: 10,
      unresolved: true,
      is_food: false,
      kst_date: '2026-10-10',
    });
  });

  it('SALE d === Σconsumes 면 OUT_UNASSIGNED 가 없다', () => {
    // prevQty=100, nextQty=90 => d=10. consumes 10개, 미지정 0개.
    const res = resolveLotWrite({
      item: baseItem,
      prevQty: 100,
      nextQty: 90,
      lotPurpose: 'SALE',
      lotPlan: { consumes: [{ lot_id: 'L1', qty: 10 }] },
      lotCtx: ctx,
      nowMs,
    });

    const unassigned = res.movements.find((m: any) => m.type === 'OUT_UNASSIGNED');
    expect(unassigned).toBeUndefined();
    expect(res.movements.every((m: any) => m.type !== 'OUT_UNASSIGNED')).toBe(true);
  });

  it('SALE 외 purpose (DIRECT_OUT 등) 면 d > Σconsumes 여도 OUT_UNASSIGNED 가 없다', () => {
    // 비식품 DIRECT_OUT 자동 차감: d=10, consumes=0 => 자동 차감 발동
    const res = resolveLotWrite({
      item: baseItem,
      prevQty: 100,
      nextQty: 90,
      lotPurpose: 'DIRECT_OUT',
      lotCtx: ctx,
      nowMs,
    });

    const unassigned = res.movements.find((m: any) => m.type === 'OUT_UNASSIGNED');
    expect(unassigned).toBeUndefined();
  });
});
