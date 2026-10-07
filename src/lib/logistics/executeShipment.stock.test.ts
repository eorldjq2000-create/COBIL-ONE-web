import { describe, it, expect, vi } from 'vitest';

vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 'TS' } }));

import { applyWarehouseUpdates } from './executeShipment.parts';

function fakeDb() {
  const logRef = { id: 'log' };
  return {
    logRef,
    db: { collection: () => ({ doc: () => ({ collection: () => ({ doc: () => logRef }) }) }) },
  };
}

describe('출하 출고 — 재고 상태·안전재고 알람 (IV4)', () => {
  it('안전재고 아래로 내려가는 출고 → 상태 갱신 + 로그 알람, 평균 단가 키 없음', () => {
    const tx = { update: vi.fn(), set: vi.fn() };
    const { db, logRef } = fakeDb();
    const ref = { id: 'item' };
    applyWarehouseUpdates(tx, db, 'C1', 'WH1', [
      { ref, currentQty: 12, shipQty: 5, itemId: 'item', itemName: '볼트', safety: 10, prevAvg: 1500 },
    ], 'u1', '담당', 'SO-1');
    const patch = tx.update.mock.calls[0][1];
    expect(patch.quantity).toBe(7);
    expect(patch.status).toBeDefined();
    expect(patch).not.toHaveProperty('moving_average_cost');
    const log = tx.set.mock.calls[0];
    expect(log[0]).toBe(logRef);
    expect(log[1]).toMatchObject({ type: 'OUT', quantity: 5, new_quantity: 7, is_alarm: true, alarm_type: 'LOW_STOCK' });
  });

  it('이미 안전재고 아래에서 더 출고 → 알람 중복 없음', () => {
    const tx = { update: vi.fn(), set: vi.fn() };
    const { db } = fakeDb();
    applyWarehouseUpdates(tx, db, 'C1', 'WH1', [
      { ref: {}, currentQty: 8, shipQty: 3, itemId: 'i', itemName: 'x', safety: 10 },
    ], 'u1', '', 'SO-2');
    expect(tx.set.mock.calls[0][1]).not.toHaveProperty('is_alarm');
  });

  it('전량 출고(0) → 품절 상태', () => {
    const tx = { update: vi.fn(), set: vi.fn() };
    const { db } = fakeDb();
    applyWarehouseUpdates(tx, db, 'C1', 'WH1', [
      { ref: {}, currentQty: 4, shipQty: 4, itemId: 'i', itemName: 'x', safety: 2 },
    ], 'u1', '', 'SO-3');
    const healthy = { update: vi.fn(), set: vi.fn() };
    applyWarehouseUpdates(healthy, db, 'C1', 'WH1', [
      { ref: {}, currentQty: 100, shipQty: 1, itemId: 'i', itemName: 'x', safety: 2 },
    ], 'u1', '', 'SO-4');
    expect(tx.update.mock.calls[0][1].quantity).toBe(0);
    expect(tx.update.mock.calls[0][1].status).not.toBe(healthy.update.mock.calls[0][1].status);
  });
});
