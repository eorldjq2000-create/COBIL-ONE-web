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
    updates,
    sets,
  };
}

describe('applyLotOnly.l6 (L6-1 공통 부품 보강)', () => {
  const itemRef = { path: 'Companies/TEST/Lists/W1/Items/IT-1', id: 'IT-1', parent: { parent: { id: 'W1' } } };
  const baseItem = { id: 'IT-1', company_code: 'TEST', quantity: 100, lot_assigned_qty: 30, is_food: false, item_name: 'TestItem', branch_uid: 'B1' };
  const baseLot = { id: 'L1', lot_number: 'LOT-1', lot_scheme: 'V2', lot_remaining_qty: 30, hold_qty: 0, expiration_date: '2026-12-31' };
  const nowMs = Date.UTC(2026, 9, 10, 0, 0, 0);

  it('1. ASSIGN 새 LOT: tx.set 1회(lotPatches 포함), lot 대상 tx.update 0회', () => {
    const { tx, updates, sets } = createMock();
    const buf = createStockTxBuffer();
    const lotPatches = { NEW_LOT_1: { lot_scheme: 'V2', inbound_kind: 'ASSIGN', custom_field: 'XYZ' } };

    const res = applyLotOnlyInTx(tx, buf, {
      op: 'ASSIGN', itemRef, item: baseItem, lotCtx: { lots: [baseLot] },
      adds: [{ lot_id: 'NEW_LOT_1', lot_number: 'L-NEW', qty: 10 }],
      actor: { uid: 'U1', role: 'admin' }, lotPatches, nowMs,
    });

    expect(res.patch.lot_assigned_qty).toBe(40);
    expect(updates.filter((u) => u.ref === itemRef)).toHaveLength(1);
    expect(updates.filter((u) => u.ref !== itemRef)).toHaveLength(0);
    const lotSet = sets.find((s) => s.ref?.id === 'NEW_LOT_1');
    expect(lotSet?.data.lot_scheme).toBe('V2');
    expect(lotSet?.data.inbound_kind).toBe('ASSIGN');
    expect(lotSet?.data.custom_field).toBe('XYZ');
    expect(lotSet?.data.lot_remaining_qty).toBe(10);
    expect(lotSet?.data.is_open).toBe(true);
  });

  it('2. 기존 LOT에 더하기: tx.update에 lotPatches 추가 필드 포함', () => {
    const { tx, updates } = createMock();
    const buf = createStockTxBuffer();
    const lotPatches = { L1: { updated_at: '2026-10-10T00:00:00.000Z', note: 'existing lot patch' } };

    const res = applyLotOnlyInTx(tx, buf, {
      op: 'ASSIGN', itemRef, item: baseItem, lotCtx: { lots: [baseLot] },
      adds: [{ lot_id: 'L1', lot_number: 'LOT-1', qty: 10 }],
      actor: { uid: 'U1', role: 'admin' }, lotPatches, nowMs,
    });

    expect(res.patch.lot_assigned_qty).toBe(40);
    const lotUpdate = updates.find((u) => u.ref?.id === 'L1');
    expect(lotUpdate?.data.lot_remaining_qty).toBe(40);
    expect(lotUpdate?.data.note).toBe('existing lot patch');
  });

  it('3. lotPatches 없는 새 LOT: 400 LOT_OP_INVALID 및 쓰기 0', () => {
    const { tx, updates, sets } = createMock();
    const buf = createStockTxBuffer();
    expect(() =>
      applyLotOnlyInTx(tx, buf, {
        op: 'ASSIGN', itemRef, item: baseItem, lotCtx: { lots: [baseLot] },
        adds: [{ lot_id: 'UNKNOWN_NEW', lot_number: 'L-ERR', qty: 10 }],
        actor: { uid: 'U1', role: 'admin' }, nowMs,
      })
    ).toThrow('LOT_OP_INVALID');
    expect(updates).toHaveLength(0);
    expect(sets).toHaveLength(0);
  });

  it('4. 이동 기록 기본 필드 및 movementExtra 합쳐짐', () => {
    const { tx, sets } = createMock();
    const buf = createStockTxBuffer();
    applyLotOnlyInTx(tx, buf, {
      op: 'ADJUST', itemRef, item: baseItem, lotCtx: { lots: [baseLot] },
      adds: [{ lot_id: 'L1', qty: 5 }], actor: { uid: 'ADMIN_1', role: 'admin' },
      reason: '정기 재고실사', movementExtra: { resolves_id: 'RES_123', custom_tag: 'AUDIT' }, nowMs,
    });

    const mvSet = sets.find((s) => s.data.type === 'ADJUST');
    expect(mvSet?.data.at instanceof Date).toBe(true);
    expect(mvSet?.data.by).toBe('ADMIN_1');
    expect(mvSet?.data.warehouse_id).toBe('W1');
    expect(mvSet?.data.inventory_item_id).toBe('IT-1');
    expect(mvSet?.data.month).toBe('2026-10');
    expect(mvSet?.data.reason).toBe('정기 재고실사');
    expect(mvSet?.data.item_name).toBe('TestItem');
    expect(mvSet?.data.branch_uid).toBe('B1');
    expect(mvSet?.data.resolves_id).toBe('RES_123');
    expect(mvSet?.data.custom_tag).toBe('AUDIT');
  });

  it('5. 기존 호출 모양(lotPatches·movementExtra 없음): patch와 lotUpdates 결과 동일', () => {
    const { tx, updates, sets } = createMock();
    const buf = createStockTxBuffer();
    const res = applyLotOnlyInTx(tx, buf, {
      op: 'ASSIGN', itemRef, item: baseItem, lotCtx: { lots: [baseLot] },
      adds: [{ lot_id: 'L1', lot_number: 'LOT-1', qty: 5 }], actor: { uid: 'U1', role: 'admin' }, nowMs,
    });

    expect(res.patch.lot_assigned_qty).toBe(35);
    expect(res.lotUpdates).toHaveLength(1);
    expect(res.lotUpdates[0].lot_remaining_qty).toBe(35);
    expect(updates.find((u) => u.ref?.id === 'L1')?.data.lot_remaining_qty).toBe(35);
    expect(sets.find((s) => s.data.type === 'ASSIGN')).toBeDefined();
  });

  it('6. 엄격 tx(읽기 뒤 쓰기) 변이 검증', () => {
    let writeStarted = false;
    const strictTx = {
      update: () => { writeStarted = true; },
      set: () => { writeStarted = true; },
    };
    const buf = createStockTxBuffer();
    const res = applyLotOnlyInTx(strictTx, buf, {
      op: 'ASSIGN', itemRef, item: baseItem, lotCtx: { lots: [baseLot] },
      adds: [{ lot_id: 'L1', qty: 5 }], actor: { uid: 'U1', role: 'admin' }, nowMs,
    });
    expect(writeStarted).toBe(true);
    expect(res.patch.lot_assigned_qty).toBe(35);
  });
});
