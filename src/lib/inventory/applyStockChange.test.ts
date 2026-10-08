import { describe, expect, it, vi } from 'vitest';
import { createStockTxBuffer, applyStockChangeInTx } from './applyStockChange';

describe('applyStockChangeInTx & createStockTxBuffer', () => {
  const createMockTx = () => {
    const writes: Array<{ type: 'update' | 'set'; ref: any; data: any }> = [];
    return {
      writes,
      update: vi.fn((ref, data) => writes.push({ type: 'update', ref, data })),
      set: vi.fn((ref, data) => writes.push({ type: 'set', ref, data })),
    };
  };

  it('버퍼 누적 (같은 path 2회 → 두 번째 prev = 첫 next)', () => {
    const tx = createMockTx();
    const buffer = createStockTxBuffer();
    const itemRef = { path: 'Companies/C1/Lists/L1/Items/I1' };
    const itRef1 = { path: 'Companies/C1/Inventory_Transactions/T1' };
    const itRef2 = { path: 'Companies/C1/Inventory_Transactions/T2' };
    const item = { item_name: '자재1', safety_stock: 5 };

    // 첫 번째 호출: 10 -> 15 (입고 +5)
    const chg1 = applyStockChangeInTx(tx, buffer, {
      itemRef, item, prevQty: 10, nextQty: 15,
      itRef: itRef1, itDoc: { id: 'T1' },
    });
    expect(chg1.itemPatch.status).toBe('정상');
    expect(buffer.get(itemRef.path)?.qty).toBe(15);

    // 두 번째 호출: 호출자가 prevQty 10을 넘기더라도 버퍼 값(15)이 prev로 사용되어 15 -> 4 (알람 교차: 15 >= 5, 4 < 5)
    const chg2 = applyStockChangeInTx(tx, buffer, {
      itemRef, item, prevQty: 10, nextQty: 4,
      itRef: itRef2, itDoc: { id: 'T2' },
    });
    // 15에서 4로 줄었으므로 알람 발생
    expect(chg2.txPatch.is_alarm).toBe(true);
    expect(chg2.txPatch.alarm_message).toBe('자재1 재고 부족: 4개 (안전재고 5개)');
    expect(buffer.get(itemRef.path)?.qty).toBe(4);
  });

  it('다른 path 독립', () => {
    const tx = createMockTx();
    const buffer = createStockTxBuffer();
    const itemRef1 = { path: 'Companies/C1/Lists/L1/Items/I1' };
    const itemRef2 = { path: 'Companies/C1/Lists/L1/Items/I2' };

    applyStockChangeInTx(tx, buffer, {
      itemRef: itemRef1, item: { item_name: '자재1' }, prevQty: 10, nextQty: 15,
      itRef: { path: 'T1' }, itDoc: {},
    });

    applyStockChangeInTx(tx, buffer, {
      itemRef: itemRef2, item: { item_name: '자재2' }, prevQty: 5, nextQty: 8,
      itRef: { path: 'T2' }, itDoc: {},
    });

    expect(buffer.get(itemRef1.path)?.qty).toBe(15);
    expect(buffer.get(itemRef2.path)?.qty).toBe(8);
  });

  it('새 버퍼는 비어 있음 (재시도 시뮬레이션: 같은 입력으로 콜백 2회 실행 → 쓰기 값 동일)', () => {
    const itemRef = { path: 'Companies/C1/Lists/L1/Items/I1' };
    const item = { item_name: '자재1', safety_stock: 5 };

    // 시도 1
    const tx1 = createMockTx();
    const buffer1 = createStockTxBuffer();
    const chg1 = applyStockChangeInTx(tx1, buffer1, {
      itemRef, item, prevQty: 10, nextQty: 15,
      itRef: { path: 'T1' }, itDoc: { memo: '시도' },
    });

    // 시도 2 (재시도: 새 버퍼)
    const tx2 = createMockTx();
    const buffer2 = createStockTxBuffer();
    const chg2 = applyStockChangeInTx(tx2, buffer2, {
      itemRef, item, prevQty: 10, nextQty: 15,
      itRef: { path: 'T1' }, itDoc: { memo: '시도' },
    });

    expect(chg1).toEqual(chg2);
    expect(tx1.writes).toEqual(tx2.writes);
  });

  it('이동평균 누적', () => {
    const tx = createMockTx();
    const buffer = createStockTxBuffer();
    const itemRef = { path: 'Companies/C1/Lists/L1/Items/I1' };
    const item = { item_name: '자재1', moving_average_cost: 1000 };

    // 첫 번째 입고: 10개 @ 1000 + 10개 @ 2000 => 20개 @ 1500
    const chg1 = applyStockChangeInTx(tx, buffer, {
      itemRef, item, prevQty: 10, nextQty: 20,
      inbound: { qty: 10, unitCost: 2000 },
      itRef: { path: 'T1' }, itDoc: {},
    });
    expect(chg1.itemPatch.moving_average_cost).toBe(1500);
    expect(buffer.get(itemRef.path)?.avgCost).toBe(1500);

    // 두 번째 입고: 20개 @ 1500 + 10개 @ 3000 => (30000 + 30000)/30 = 2000
    const chg2 = applyStockChangeInTx(tx, buffer, {
      itemRef, item, prevQty: 10, nextQty: 30,
      inbound: { qty: 10, unitCost: 3000 },
      itRef: { path: 'T2' }, itDoc: {},
    });
    expect(chg2.itemPatch.moving_average_cost).toBe(2000);
    expect(buffer.get(itemRef.path)?.avgCost).toBe(2000);
  });
});
