import { describe, it, expect } from 'vitest';
import { applyLotOnlyInTx } from './applyLotOnly';
import { createStockTxBuffer } from '../applyStockChange';

function createMock() {
  const updates: Array<{ ref: any; data: any }> = [];
  const sets: Array<{ ref: any; data: any }> = [];
  return {
    tx: {
      update: (ref: any, data: any) => updates.push({ ref, data }),
      set: (ref: any, data: any) => sets.push({ ref, data }),
    },
    updates, sets,
  };
}

describe('applyLotOnlyInTx (LOT 전용 트랜잭션 쓰기)', () => {
  const itemRef = { path: 'Companies/TEST/WarehouseItems/IT-1', id: 'IT-1' };
  const baseItem = { id: 'IT-1', company_code: 'TEST', quantity: 100, lot_assigned_qty: 30, is_food: false };
  const baseLot = { id: 'L1', lot_number: 'LOT-1', lot_scheme: 'V2', lot_remaining_qty: 30, hold_qty: 0, expiration_date: '2026-12-31' };
  const nowMs = Date.UTC(2026, 9, 9, 0, 0, 0); // 2026-10-09

  it('1. op 유효성 검사: 누락/알수없음/인자 불일치 -> 400 LOT_OP_INVALID 및 쓰기 0', () => {
    const { tx, updates, sets } = createMock();
    const buf = createStockTxBuffer();
    const ctx = { lots: [baseLot] };

    expect(() => applyLotOnlyInTx(tx, buf, { op: '', itemRef, item: baseItem, lotCtx: ctx, nowMs })).toThrow('LOT_OP_INVALID');
    expect(() => applyLotOnlyInTx(tx, buf, { op: 'UNKNOWN', itemRef, item: baseItem, lotCtx: ctx, nowMs })).toThrow('LOT_OP_INVALID');
    expect(() => applyLotOnlyInTx(tx, buf, { op: 'ASSIGN', itemRef, item: baseItem, lotCtx: ctx, adds: [{ qty: 5 }], consumes: [{ lot_id: 'L1', qty: 5 }], nowMs })).toThrow('LOT_OP_INVALID');
    expect(() => applyLotOnlyInTx(tx, buf, { op: 'MIGRATE', itemRef, item: baseItem, lotCtx: ctx, adds: [{ qty: 5 }], nowMs })).toThrow('LOT_OP_INVALID');
    expect(() => applyLotOnlyInTx(tx, buf, { op: 'RETRO_OUT', itemRef, item: baseItem, lotCtx: ctx, adds: [{ qty: 5 }], nowMs })).toThrow('LOT_OP_INVALID');
    expect(() => applyLotOnlyInTx(tx, buf, { op: 'ADJUST', itemRef, item: baseItem, lotCtx: ctx, adds: [{ lot_id: 'L1', qty: 5 }], consumes: [{ lot_id: 'L1', qty: 5 }], nowMs })).toThrow('LOT_OP_INVALID');
    expect(() => applyLotOnlyInTx(tx, buf, { op: 'RECONCILE', itemRef, item: baseItem, lotCtx: ctx, nowMs })).toThrow('LOT_OP_INVALID');
    expect(updates.length).toBe(0);
    expect(sets.length).toBe(0);
  });

  it('2. 카운터 불일치 fail-closed: 플래그 true 또는 Σ!=A 시 RECONCILE 외 모든 op 거부 및 쓰기 0', () => {
    const { tx, updates, sets } = createMock();
    const buf = createStockTxBuffer();
    const mismatchItem = { ...baseItem, lot_counter_mismatch: true };
    const ctx = { lots: [baseLot] };

    expect(() => applyLotOnlyInTx(tx, buf, { op: 'ASSIGN', itemRef, item: mismatchItem, lotCtx: ctx, adds: [{ qty: 5 }], nowMs })).toThrow('LOT_COUNTER_MISMATCH');
    expect(() => applyLotOnlyInTx(tx, buf, { op: 'MIGRATE', itemRef, item: mismatchItem, lotCtx: ctx, legacyLot: { id: 'OLD-1' }, adds: [{ qty: 5 }], nowMs })).toThrow('LOT_COUNTER_MISMATCH');
    expect(() => applyLotOnlyInTx(tx, buf, { op: 'RETRO_OUT', itemRef, item: mismatchItem, lotCtx: ctx, consumes: [{ lot_id: 'L1', qty: 5 }], nowMs })).toThrow('LOT_COUNTER_MISMATCH');
    expect(() => applyLotOnlyInTx(tx, buf, { op: 'ADJUST', itemRef, item: mismatchItem, lotCtx: ctx, adds: [{ lot_id: 'L1', qty: 5 }], actor: { uid: 'U1', role: 'admin' }, nowMs })).toThrow('LOT_COUNTER_MISMATCH');
    expect(() => applyLotOnlyInTx(tx, buf, { op: 'AUTO_OUT_FIX', itemRef, item: mismatchItem, lotCtx: { lots: [baseLot, { ...baseLot, id: 'L2' }] }, autoOut: { from_lot: 'L1', to_lot: 'L2', qty: 5 }, nowMs })).toThrow('LOT_COUNTER_MISMATCH');
    expect(updates.length).toBe(0);
    expect(sets.length).toBe(0);
  });

  it('3. RETRO_OUT: 식품 409 거부, 만료 비식품 W 거부/M+사유 통과, 품목 quantity 키 0', () => {
    const { tx, updates, sets } = createMock();
    const buf = createStockTxBuffer();
    const foodItem = { ...baseItem, is_food: true };
    const expLot = { ...baseLot, expiration_date: '2026-09-01' };
    const ctxExp = { lots: [expLot] };

    expect(() => applyLotOnlyInTx(tx, buf, { op: 'RETRO_OUT', itemRef, item: foodItem, lotCtx: { lots: [baseLot] }, consumes: [{ lot_id: 'L1', qty: 5 }], nowMs })).toThrow('LOT_FOOD_NO_RETRO');
    expect(() => applyLotOnlyInTx(tx, buf, { op: 'RETRO_OUT', itemRef, item: baseItem, lotCtx: ctxExp, consumes: [{ lot_id: 'L1', qty: 5 }], actor: { uid: 'U1', role: 'staff' }, refDate: '2026-10-09', nowMs })).toThrow('LOT_EXPIRED_OVERRIDE_REQUIRED');

    const res = applyLotOnlyInTx(tx, buf, { op: 'RETRO_OUT', itemRef, item: baseItem, lotCtx: ctxExp, consumes: [{ lot_id: 'L1', qty: 5 }], actor: { uid: 'U1', role: 'admin' }, reason: '관리자 승인', refDate: '2026-10-09', nowMs });
    expect(res.patch.lot_assigned_qty).toBe(25);
    expect('quantity' in updates[0].data).toBe(false);
    expect(sets[0].data.is_food).toBe(false);
    expect(typeof sets[0].data.kst_date).toBe('string');
  });

  it('4. ADJUST: W 거부, 만료 식품 감소 거부, A>Q 거부, M 성공 (보류 축소 포함)', () => {
    const { tx, updates, sets } = createMock();
    const buf = createStockTxBuffer();
    const foodItem = { ...baseItem, is_food: true };
    const expFoodLot = { ...baseLot, expiration_date: '2026-09-01' };

    expect(() => applyLotOnlyInTx(tx, buf, { op: 'ADJUST', itemRef, item: baseItem, lotCtx: { lots: [baseLot] }, adds: [{ lot_id: 'L1', qty: 5 }], actor: { uid: 'U1', role: 'staff' }, nowMs })).toThrow('LOT_PERMISSION_DENIED');
    expect(() => applyLotOnlyInTx(tx, buf, { op: 'ADJUST', itemRef, item: foodItem, lotCtx: { lots: [expFoodLot] }, consumes: [{ lot_id: 'L1', qty: 5 }], actor: { uid: 'U1', role: 'admin' }, nowMs })).toThrow('LOT_EXPIRED_FOOD');
    expect(() => applyLotOnlyInTx(tx, buf, { op: 'ADJUST', itemRef, item: baseItem, lotCtx: { lots: [baseLot] }, adds: [{ lot_id: 'L1', qty: 80 }], actor: { uid: 'U1', role: 'admin' }, nowMs })).toThrow('LOT_ASSIGN_REQUIRED');

    const heldLot = { ...baseLot, hold_qty: 20 };
    const res = applyLotOnlyInTx(tx, buf, { op: 'ADJUST', itemRef, item: { ...baseItem, qc_hold_qty: 20 }, lotCtx: { lots: [heldLot] }, consumes: [{ lot_id: 'L1', qty: 15 }], actor: { uid: 'U1', role: 'admin' }, nowMs });
    expect(res.patch.lot_assigned_qty).toBe(15);
    expect(res.patch.qc_hold_qty).toBe(15);
    expect('quantity' in updates[0].data).toBe(false);
    expect(sets[0].data.is_food).toBe(false);
  });

  it('5. ASSIGN 및 MIGRATE: 식품 기한 빈칸 거부, MIGRATE 이미 V2 거부, 성공 시 정상 갱신', () => {
    const { tx, updates, sets } = createMock();
    const buf = createStockTxBuffer();
    const foodItem = { ...baseItem, is_food: true };

    expect(() => applyLotOnlyInTx(tx, buf, { op: 'ASSIGN', itemRef, item: foodItem, lotCtx: { lots: [baseLot] }, adds: [{ lot_id: 'L1', qty: 5, expiration_date: '' }], nowMs })).toThrow('FOOD_EXPIRY_REQUIRED');
    expect(() => applyLotOnlyInTx(tx, buf, { op: 'MIGRATE', itemRef, item: foodItem, lotCtx: { lots: [baseLot] }, legacyLot: { id: 'OLD', lot_scheme: 'OLD' }, adds: [{ qty: 5, expiration_date: '' }], nowMs })).toThrow('FOOD_EXPIRY_REQUIRED');
    expect(() => applyLotOnlyInTx(tx, buf, { op: 'MIGRATE', itemRef, item: baseItem, lotCtx: { lots: [baseLot] }, legacyLot: { id: 'OLD', lot_scheme: 'V2' }, adds: [{ qty: 5 }], nowMs })).toThrow('LOT_ALREADY_V2');

    const resAssign = applyLotOnlyInTx(tx, buf, { op: 'ASSIGN', itemRef, item: baseItem, lotCtx: { lots: [baseLot] }, adds: [{ lot_id: 'L1', qty: 10 }], nowMs });
    expect(resAssign.patch.lot_assigned_qty).toBe(40);
    expect('quantity' in updates[0].data).toBe(false);
    expect(sets[0].data.is_food).toBe(false);

    const resMigrate = applyLotOnlyInTx(tx, buf, { op: 'MIGRATE', itemRef, item: { ...baseItem, lot_assigned_qty: 40, lot_legacy_open: 2 }, lotCtx: { lots: [{ ...baseLot, lot_remaining_qty: 40 }] }, legacyLot: { id: 'OLD', lot_scheme: 'LEGACY' }, adds: [{ qty: 5 }], nowMs });
    expect(resMigrate.patch.lot_assigned_qty).toBe(45);
    expect(resMigrate.patch.lot_legacy_open).toBe(1);
  });

  it('6. AUTO_OUT_FIX: 식품 거부, from 누락 거부, qty>open 거부, to 만료 W 거부, A=Q 성공', () => {
    const { tx, updates, sets } = createMock();
    const buf = createStockTxBuffer();
    const foodItem = { ...baseItem, is_food: true };
    const l1 = { ...baseLot, id: 'L1', lot_remaining_qty: 20 };
    const l2 = { ...baseLot, id: 'L2', lot_remaining_qty: 10, expiration_date: '2026-09-01' };
    const ctx = { lots: [l1, l2] };
    const autoOut = { from_lot: 'L1', to_lot: 'L2', qty: 5, consumes: [{ lot_id: 'L1', open_qty: 4 }] };

    expect(() => applyLotOnlyInTx(tx, buf, { op: 'AUTO_OUT_FIX', itemRef, item: foodItem, lotCtx: ctx, autoOut, nowMs })).toThrow('LOT_OP_INVALID');
    expect(() => applyLotOnlyInTx(tx, buf, { op: 'AUTO_OUT_FIX', itemRef, item: baseItem, lotCtx: ctx, autoOut: { from_lot: 'NO_LOT', to_lot: 'L2', qty: 2, consumes: [{ lot_id: 'L1', open_qty: 5 }] }, nowMs })).toThrow('LOT_INVALID');
    expect(() => applyLotOnlyInTx(tx, buf, { op: 'AUTO_OUT_FIX', itemRef, item: baseItem, lotCtx: ctx, autoOut, nowMs })).toThrow('AUTO_OUT_FIX_OVER');
    expect(() => applyLotOnlyInTx(tx, buf, { op: 'AUTO_OUT_FIX', itemRef, item: baseItem, lotCtx: ctx, autoOut: { from_lot: 'L1', to_lot: 'L2', qty: 3, consumes: [{ lot_id: 'L1', open_qty: 5 }] }, actor: { uid: 'U1', role: 'staff' }, nowMs })).toThrow('LOT_PERMISSION_DENIED');

    const exactItem = { ...baseItem, quantity: 30, lot_assigned_qty: 30 };
    const validOut = { from_lot: 'L1', to_lot: 'L2', qty: 3, consumes: [{ lot_id: 'L1', open_qty: 5 }] };
    const res = applyLotOnlyInTx(tx, buf, { op: 'AUTO_OUT_FIX', itemRef, item: exactItem, lotCtx: ctx, autoOut: validOut, actor: { uid: 'U1', role: 'admin' }, nowMs });
    expect(res.patch.lot_assigned_qty).toBe(30); // A 불변
    expect('quantity' in updates[updates.length - 3].data).toBe(false);
    expect(sets[sets.length - 1].data.type).toBe('AUTO_OUT_FIX');
  });

  it('7. RECONCILE: W 거부, 결과 A>Q 거부, 만료식품 감소초과 거부, 불일치 상태 성공', () => {
    const { tx, updates, sets } = createMock();
    const buf = createStockTxBuffer();
    const mismatchItem = { ...baseItem, lot_counter_mismatch: true, lot_assigned_qty: 30 };
    const l1 = { ...baseLot, id: 'L1', lot_remaining_qty: 15 };
    const l2 = { ...baseLot, id: 'L2', lot_remaining_qty: 10 };
    const ctx = { lots: [l1, l2] }; // sigma = 25 != assigned 30

    expect(() => applyLotOnlyInTx(tx, buf, { op: 'RECONCILE', itemRef, item: mismatchItem, lotCtx: ctx, corrections: [{ lot_id: 'L1', new_remaining: 15 }], actor: { uid: 'U1', role: 'staff' }, nowMs })).toThrow('LOT_PERMISSION_DENIED');
    expect(() => applyLotOnlyInTx(tx, buf, { op: 'RECONCILE', itemRef, item: { ...mismatchItem, quantity: 20 }, lotCtx: ctx, corrections: [{ lot_id: 'L1', new_remaining: 15 }, { lot_id: 'L2', new_remaining: 10 }], actor: { uid: 'U1', role: 'admin' }, nowMs })).toThrow('RECONCILE_INVALID');

    const foodItem = { ...baseItem, is_food: true, quantity: 20, lot_assigned_qty: 25 };
    const expFood = { ...baseLot, id: 'L1', lot_remaining_qty: 25, expiration_date: '2026-09-01' };
    expect(() => applyLotOnlyInTx(tx, buf, { op: 'RECONCILE', itemRef, item: foodItem, lotCtx: { lots: [expFood] }, corrections: [{ lot_id: 'L1', new_remaining: 10 }], actor: { uid: 'U1', role: 'admin' }, nowMs })).toThrow('RECONCILE_INVALID');

    const res = applyLotOnlyInTx(tx, buf, { op: 'RECONCILE', itemRef, item: mismatchItem, lotCtx: ctx, corrections: [{ lot_id: 'L1', new_remaining: 20 }, { lot_id: 'L2', new_remaining: 10 }], actor: { uid: 'U1', role: 'admin' }, nowMs });
    expect(res.patch.lot_assigned_qty).toBe(30);
    expect(res.patch.lot_counter_mismatch).toBe(false);
    expect('quantity' in updates[updates.length - 3].data).toBe(false);
    expect(sets[sets.length - 1].data.type).toBe('RECONCILE');
  });
});
