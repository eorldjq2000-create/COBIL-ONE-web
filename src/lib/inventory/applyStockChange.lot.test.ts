import { describe, it, expect, vi } from 'vitest';
import { applyStockChangeInTx, createStockTxBuffer } from './applyStockChange';
import { toKstDateString } from '@/lib/kst';

describe('applyStockChange.lot (공통 재고 쓰기 함수 LOT 가드 연결)', () => {
  const makeTx = () => ({ update: vi.fn(), set: vi.fn() });
  const nowMs = Date.UTC(2026, 9, 9, 0, 0, 0); // 2026-10-09 KST
  const itemRef = { path: 'Companies/COMP/Lists/WH/Items/IT-LOT', id: 'IT-LOT' };
  const baseLot = { id: 'L1', lot_number: 'LOT-1', lot_scheme: 'V2', lot_remaining_qty: 30, hold_qty: 0, expiration_date: '2026-12-31' };

  it('비LOT 품목 writeData 가 기존과 바이트 동일 (JSON.stringify 비교)', () => {
    const tx = makeTx();
    const buffer = createStockTxBuffer();
    const nonLotRef = { path: 'Companies/COMP/Lists/WH/Items/IT-NONLOT', id: 'IT-NONLOT' };
    const item = { quantity: 10, moving_average_cost: 1000, safety_stock: 5, item_name: '일반 품목' };

    applyStockChangeInTx(tx, buffer, { itemRef: nonLotRef, item, prevQty: 10, nextQty: 8 });

    expect(tx.update).toHaveBeenCalledTimes(1);
    const writeData = tx.update.mock.calls[0][1];
    expect(JSON.stringify(writeData)).toBe(JSON.stringify({ quantity: 8, status: '정상' }));
    expect(writeData).not.toHaveProperty('lot_assigned_qty');
    expect(tx.set).toHaveBeenCalledTimes(0);
  });

  it('LOT 품목 감소 거부 → tx.update · tx.set 0회', () => {
    const tx = makeTx();
    const buffer = createStockTxBuffer();
    const foodItem = { id: 'IT-LOT', quantity: 50, lot_assigned_qty: 30, lot_tracked: true, is_food: true };
    const lotCtx = { lots: [{ ...baseLot }] };

    expect(() =>
      applyStockChangeInTx(tx, buffer, {
        itemRef, item: foodItem, prevQty: 50, nextQty: 40, lotPurpose: 'DIRECT_OUT', lotCtx, nowMs,
      })
    ).toThrow('LOT_SELECT_REQUIRED');

    expect(tx.update).toHaveBeenCalledTimes(0);
    expect(tx.set).toHaveBeenCalledTimes(0);
  });

  it('통과 → 품목 update 1회에 lot_assigned_qty 포함 · LOT 문서 update · LotMovements set (⑦ 필드 단언)', () => {
    const tx = makeTx();
    const buffer = createStockTxBuffer();
    const foodItem = { id: 'IT-LOT', quantity: 50, lot_assigned_qty: 30, lot_tracked: true, is_food: true, moving_average_cost: 2000 };
    const lotCtx = { lots: [{ ...baseLot }] };
    const approval = { request_id: 'REQ-100', requested_by: 'user-a', approved_by: 'user-b', solo: false, active_admin_count: 2 };

    applyStockChangeInTx(tx, buffer, {
      itemRef, item: foodItem, prevQty: 50, nextQty: 40, lotPurpose: 'DIRECT_OUT',
      lotPlan: { consumes: [{ lot_id: 'L1', qty: 10 }] }, lotCtx, actor: { uid: 'user-b', role: 'admin' }, approval, nowMs,
    });

    expect(tx.update).toHaveBeenCalledTimes(2);
    const itemUpdateCall = tx.update.mock.calls.find((call: any[]) => call[0] === itemRef);
    expect(itemUpdateCall).toBeDefined();
    expect(itemUpdateCall![1]).toMatchObject({ quantity: 40, lot_assigned_qty: 20 });

    const lotUpdateCall = tx.update.mock.calls.find((call: any[]) => call[0]?.id === 'L1' || call[0]?.path?.includes('InventoryLots/L1'));
    expect(lotUpdateCall).toBeDefined();
    expect(lotUpdateCall![1]).toMatchObject({ lot_remaining_qty: 20, is_open: true, hold_qty: 0 });

    expect(tx.set).toHaveBeenCalledTimes(1);
    const movementCall = tx.set.mock.calls[0];
    expect(movementCall[0].path).toContain('LotMovements');
    expect(movementCall[1]).toMatchObject({
      type: 'OUT_DIRECT', lot_id: 'L1', qty: 10, is_food: true, kst_date: toKstDateString(new Date(nowMs)),
      approval: { request_id: 'REQ-100', requested_by: 'user-a', approved_by: 'user-b', solo: false },
    });
  });

  it('같은 LOT 두 번 감소 버퍼 누적', () => {
    const tx = makeTx();
    const buffer = createStockTxBuffer();
    const item = { id: 'IT-LOT', quantity: 50, lot_assigned_qty: 30, lot_tracked: true, is_food: false, moving_average_cost: 1000 };
    const lotCtx = { lots: [{ ...baseLot }] };

    applyStockChangeInTx(tx, buffer, {
      itemRef, item, prevQty: 50, nextQty: 45, lotPurpose: 'DIRECT_OUT',
      lotPlan: { consumes: [{ lot_id: 'L1', qty: 5 }] }, lotCtx, nowMs,
    });
    applyStockChangeInTx(tx, buffer, {
      itemRef, item, prevQty: 45, nextQty: 40, lotPurpose: 'DIRECT_OUT',
      lotPlan: { consumes: [{ lot_id: 'L1', qty: 3 }] }, lotCtx, nowMs,
    });

    expect(buffer.get('lot:L1')?.qty).toBe(22);
    expect(buffer.get(itemRef.path)?.lotAssignedQty).toBe(22);
    expect(buffer.get(itemRef.path)?.qty).toBe(40);

    const lotCalls = tx.update.mock.calls.filter((c: any[]) => c[0]?.id === 'L1' || c[0]?.path?.includes('InventoryLots/L1'));
    const lastLotCall = lotCalls[lotCalls.length - 1];
    expect(lastLotCall![1].lot_remaining_qty).toBe(22);
  });

  it('lotCtx 없는 LOT 품목 감소 → LOT_CTX_REQUIRED', () => {
    const tx = makeTx();
    const buffer = createStockTxBuffer();
    const lotItem = { id: 'IT-LOT', quantity: 50, lot_assigned_qty: 30, lot_tracked: true };

    expect(() =>
      applyStockChangeInTx(tx, buffer, { itemRef, item: lotItem, prevQty: 50, nextQty: 45, lotPurpose: 'DIRECT_OUT', nowMs })
    ).toThrow('LOT_CTX_REQUIRED');
  });
});
