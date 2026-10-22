import { describe, it, expect } from 'vitest';
import { releaseOut, executeReleaseOutInTx } from './lotReleaseOut';

function createMockDb(store: { item?: any; lot?: any; keys?: Map<string, any>; openLots?: any[] }, writes: any[] = []) {
  const lotItem = store.lot;
  const itemDoc = store.item;
  const itemRef = {
    id: lotItem?.inventory_item_id || 'I1',
    path: `Companies/CC/Lists/${lotItem?.warehouse_id || 'W1'}/Items/${lotItem?.inventory_item_id || 'I1'}`,
    get: async () => ({ exists: Boolean(itemDoc), data: () => itemDoc }),
  };
  const lotRef = {
    id: lotItem?.id || 'LOT_1',
    path: `Companies/CC/InventoryLots/${lotItem?.id || 'LOT_1'}`,
    get: async () => ({ exists: Boolean(lotItem), id: lotItem?.id || 'LOT_1', data: () => lotItem }),
  };
  return {
    collection: (_c1: string) => ({
      doc: (_d1: string) => ({
        collection: (c2: string) => ({
          doc: (d2?: string) => {
            if (c2 === 'LotMoveKeys') {
              const k = d2 || '';
              return { id: k, path: `Companies/CC/LotMoveKeys/${k}`, get: async () => ({ exists: Boolean(store.keys?.has(k)), data: () => store.keys?.get(k) }) };
            }
            if (c2 === 'InventoryLots') return lotRef;
            if (c2 === 'Inventory_Transactions') return { id: d2 || 'IT_1', path: `Companies/CC/Inventory_Transactions/${d2 || 'IT_1'}` };
            if (c2 === 'LotMovements') return { id: d2 || 'LM_1', path: `Companies/CC/LotMovements/${d2 || 'LM_1'}` };
            return {
              id: d2 || 'doc1', path: `Companies/CC/${c2}/${d2 || 'doc1'}`,
              collection: (c3: string) => ({ doc: () => c3 === 'Items' ? itemRef : { id: 'd', get: async () => ({ exists: true, data: () => ({}) }) } }),
            };
          },
          where: () => ({ where: () => ({ where: () => ({ where: () => ({ limit: () => ({
            get: async () => ({ docs: (store.openLots ?? (lotItem && lotItem.lot_scheme === 'V2' && lotItem.is_open !== false ? [lotItem] : [])).map((l: any) => ({ id: l.id || 'LOT_1', data: () => l })) }),
          }) }) }) }) }),
        }),
      }),
    }),
    runTransaction: async (cb: any) => {
      let writesStarted = false;
      return cb({
        get: async (ref: any) => {
          if (writesStarted) throw new Error('READ_AFTER_WRITE');
          return ref?.get ? ref.get() : { exists: false };
        },
        update: (ref: any, data: any) => { writesStarted = true; writes.push({ type: 'update', ref, data }); },
        set: (ref: any, data: any) => {
          writesStarted = true; writes.push({ type: 'set', ref, data });
          if (ref?.path?.includes('LotMoveKeys')) store.keys?.set(ref.id, data);
        },
      });
    },
  };
}

describe('lotReleaseOut service', () => {
  const actor = { uid: 'u1', role: 'admin', company_code: 'CC', name: 'Admin', rank: 'M', branch_code: 'HQ', userData: {} };
  const baseLot = { id: 'LOT_1', warehouse_id: 'W1', inventory_item_id: 'I1', lot_scheme: 'V2', lot_remaining_qty: 10, is_open: true, hold_qty: 0 };
  const baseItem = { quantity: 50, lot_assigned_qty: 10, lot_tracked: true, company_code: 'CC' };
  const nowMs = 1700000000000;

  it('비식품 정상(폐기, 반품, 시험) 및 만료/보류 LOT 처리', async () => {
    const writes: any[] = [];
    const db = createMockDb({ item: { ...baseItem }, lot: { ...baseLot }, keys: new Map() }, writes);
    const res = await releaseOut(db, actor, 'LOT_1', { qty: 4, purpose: 'DISPOSAL', reason: '폐기사유', idem_key: 'key_disp_12345678' }, nowMs);
    expect(res['lot_remaining_qty']).toBe(6);
    expect(res.item_quantity).toBe(46);
    const itWrite = writes.find(w => w.type === 'set' && w.ref?.path?.includes('Inventory_Transactions'));
    expect(itWrite?.data.sub_type).toBe('LOT폐기');
    expect(itWrite?.data.memo).toBe('폐기사유');
    const mvWrite = writes.find(w => w.type === 'set' && w.ref?.path?.includes('LotMovements'));
    expect(mvWrite?.data.purpose).toBe('DISPOSAL');
    expect(mvWrite?.data.sub_type).toBe('LOT폐기');

    for (const [pKey, expPurp, expSub] of [['SUPPLIER_RETURN', 'LOT_RETURN', 'LOT반품'], ['TEST', 'TEST', 'LOT시험']] as const) {
      writes.length = 0;
      await releaseOut(db, actor, 'LOT_1', { qty: 2, purpose: pKey, reason: '사유', idem_key: `key_${pKey}_1234` }, nowMs);
      const mv = writes.find(w => w.type === 'set' && w.ref?.path?.includes('LotMovements'));
      expect(mv?.data.purpose).toBe(expPurp);
      expect(mv?.data.sub_type).toBe(expSub);
    }

    const dbExp = createMockDb({ item: { ...baseItem }, lot: { ...baseLot, expiration_date: '2020-01-01' }, keys: new Map() });
    const resExp = await releaseOut(dbExp, actor, 'LOT_1', { qty: 3, purpose: 'DISPOSAL', reason: '만료', idem_key: 'k_exp_1234567890' }, nowMs);
    expect(resExp['lot_remaining_qty']).toBe(7);

    writes.length = 0;
    const dbHold = createMockDb({ item: { ...baseItem, qc_hold_qty: 5 }, lot: { ...baseLot, hold_qty: 5 }, keys: new Map() }, writes);
    await releaseOut(dbHold, actor, 'LOT_1', { qty: 3, purpose: 'DISPOSAL', reason: '보류차감', idem_key: 'k_hld_1234567890' }, nowMs);
    expect(writes.find(w => w.type === 'update' && w.ref?.path?.includes('Items'))?.data.qc_hold_qty).toBe(2);
    expect(writes.find(w => w.type === 'update' && w.ref?.path?.includes('InventoryLots'))?.data.hold_qty).toBe(2);
  });

  it('경계 및 예외: 잔량전량/초과, 재고부족, 무효수량/사유/목적', async () => {
    const writes: any[] = [];
    const db = createMockDb({ item: { ...baseItem, lot_assigned_qty: 5 }, lot: { ...baseLot, lot_remaining_qty: 5 }, keys: new Map() }, writes);
    const res = await releaseOut(db, actor, 'LOT_1', { qty: 5, purpose: 'DISPOSAL', reason: '전량', idem_key: 'k_eq_12345678901' }, nowMs);
    expect(res['lot_remaining_qty']).toBe(0);
    expect(writes.find(w => w.type === 'update' && w.ref?.path?.includes('InventoryLots'))?.data.is_open).toBe(false);

    writes.length = 0;
    await expect(releaseOut(db, actor, 'LOT_1', { qty: 6, purpose: 'DISPOSAL', reason: '초과', idem_key: 'k_ov_12345678901' }, nowMs)).rejects.toThrow('LOT_SHORT');
    expect(writes).toHaveLength(0);

    const dbIns = createMockDb({ item: { ...baseItem, quantity: 3, lot_assigned_qty: 10 }, lot: { ...baseLot, lot_remaining_qty: 10 }, keys: new Map() });
    await expect(releaseOut(dbIns, actor, 'LOT_1', { qty: 5, purpose: 'DISPOSAL', reason: '부족', idem_key: 'k_ins_1234567890' }, nowMs)).rejects.toThrow('INSUFFICIENT_STOCK');

    const dbInv = createMockDb({ item: { ...baseItem }, lot: { ...baseLot }, keys: new Map() });
    for (const q of [0, -1, 1.5]) {
      await expect(releaseOut(dbInv, actor, 'LOT_1', { qty: q, purpose: 'DISPOSAL', reason: '오류', idem_key: `k_inv_${q}_123456` }, nowMs)).rejects.toThrow('INVALID_QTY');
    }
    for (const p of ['disposal', 'LOT_RETURN', 'UNASSIGNED_WRITEOFF', 'DISPOSAL ']) {
      await expect(releaseOut(dbInv, actor, 'LOT_1', { qty: 1, purpose: p, reason: '사유', idem_key: `k_p_${p.trim()}_1234` }, nowMs)).rejects.toThrow('INVALID_PURPOSE');
    }
    await expect(releaseOut(dbInv, actor, 'LOT_1', { qty: 1, purpose: 'DISPOSAL', reason: '', idem_key: 'k_r_empty_12345' }, nowMs)).rejects.toThrow('INVALID_REASON');
    await expect(releaseOut(dbInv, actor, 'LOT_1', { qty: 1, purpose: 'DISPOSAL', reason: 'a'.repeat(201), idem_key: 'k_r_201_123456' }, nowMs)).rejects.toThrow('INVALID_REASON');
  });

  it('식품 품목 가드 및 executeReleaseOutInTx 승인 경로 검증', async () => {
    const writes: any[] = [];
    const foodItem = { ...baseItem, is_food: true };
    const db = createMockDb({ item: foodItem, lot: { ...baseLot } }, writes);
    await expect(releaseOut(db, actor, 'LOT_1', { qty: 2, purpose: 'DISPOSAL', reason: '식품', idem_key: 'k_food_123456789' }, nowMs)).rejects.toThrow('LOT_FOOD_APPROVAL_REQUIRED');
    expect(writes).toHaveLength(0);

    const tx = { update: (ref: any, data: any) => writes.push({ type: 'update', ref, data }), set: (ref: any, data: any) => writes.push({ type: 'set', ref, data }) };
    const itemRef = { id: 'I1', path: 'Companies/CC/Lists/W1/Items/I1' };
    const approval = { request_id: 'REQ1', requested_by: 'u_req', approved_by: 'u1', solo: false, active_admin_count: 2 };
    const res = executeReleaseOutInTx(tx as any, db, {
      cc: 'CC', actor, lot: { ...baseLot }, itemRef, item: foodItem, lotCtx: { lots: [{ ...baseLot }] },
      qty: 2, purposeKey: 'DISPOSAL', reason: '승인폐기', nowMs, approval,
    });
    expect(res['lot_remaining_qty']).toBe(8);
    expect(writes.find(w => w.type === 'set' && w.ref?.path?.includes('LotMovements'))?.data.approval?.request_id).toBe('REQ1');

    const invalidApproval = { ...approval, approved_by: 'other_admin' };
    expect(() => executeReleaseOutInTx(tx as any, db, {
      cc: 'CC', actor, lot: { ...baseLot }, itemRef: { id: 'I1', path: 'p' }, item: foodItem, lotCtx: { lots: [{ ...baseLot }] },
      qty: 2, purposeKey: 'DISPOSAL', reason: '승인오류', nowMs, approval: invalidApproval,
    })).toThrow('LOT_FOOD_APPROVAL_REQUIRED');
  });

  it('LOT_INVALID, LOT_NOT_FOUND, 카운터불일치, 201개초과, 멱등성, 동시실행', async () => {
    const dbOld = createMockDb({ item: { ...baseItem }, lot: { ...baseLot, lot_scheme: 'V1' }, keys: new Map() });
    await expect(releaseOut(dbOld, actor, 'LOT_1', { qty: 1, purpose: 'DISPOSAL', reason: '옛', idem_key: 'k_old_1234567890' }, nowMs)).rejects.toThrow('LOT_INVALID');
    const dbNone = createMockDb({ item: { ...baseItem }, lot: undefined, keys: new Map() });
    await expect(releaseOut(dbNone, actor, 'NO_LOT', { qty: 1, purpose: 'DISPOSAL', reason: '없', idem_key: 'k_nl_1234567890' }, nowMs)).rejects.toThrow('LOT_NOT_FOUND');
    const dbDiff = createMockDb({ item: { ...baseItem }, lot: { ...baseLot, company_code: 'OTHER' }, keys: new Map() });
    await expect(releaseOut(dbDiff, actor, 'LOT_1', { qty: 1, purpose: 'DISPOSAL', reason: '타사', idem_key: 'k_cc_1234567890' }, nowMs)).rejects.toThrow('LOT_NOT_FOUND');
    const dbMis = createMockDb({ item: { ...baseItem, lot_assigned_qty: 20 }, lot: { ...baseLot }, keys: new Map() });
    await expect(releaseOut(dbMis, actor, 'LOT_1', { qty: 1, purpose: 'DISPOSAL', reason: '불일치', idem_key: 'k_mis_1234567890' }, nowMs)).rejects.toThrow('LOT_COUNTER_MISMATCH');
    const dbLim = createMockDb({ item: { ...baseItem }, lot: { ...baseLot }, openLots: Array.from({ length: 201 }, (_, i) => ({ ...baseLot, id: `L_${i}` })), keys: new Map() });
    await expect(releaseOut(dbLim, actor, 'LOT_1', { qty: 1, purpose: 'DISPOSAL', reason: '초과', idem_key: 'k_lim_1234567890' }, nowMs)).rejects.toThrow('LOT_OPEN_LIMIT');
    const writes: any[] = [];
    const keys = new Map<string, any>();
    const dbIdem = createMockDb({ item: { ...baseItem }, lot: { ...baseLot }, keys }, writes);
    const body = { qty: 2, purpose: 'DISPOSAL', reason: '멱등', idem_key: 'k_idem_123456789012' };
    const r1 = await releaseOut(dbIdem, actor, 'LOT_1', body, nowMs);
    const wCount = writes.length;
    const r2 = await releaseOut(dbIdem, actor, 'LOT_1', body, nowMs);
    expect(r1['lot_remaining_qty']).toBe(8);
    expect(r2['lot_remaining_qty']).toBe(8);
    expect(writes.length).toBe(wCount);
    await expect(releaseOut(dbIdem, actor, 'LOT_1', { ...body, qty: 3 }, nowMs)).rejects.toThrow('IDEMPOTENCY_CONFLICT');

    let curLot = { ...baseLot, lot_remaining_qty: 5 };
    let curItem = { ...baseItem, lot_assigned_qty: 5 };
    let chain = Promise.resolve();
    const dbSim = {
      collection: (_c: string) => ({ doc: () => ({ collection: (c2: string) => ({ doc: (d2?: string) => {
        if (c2 === 'LotMoveKeys') return { id: d2, path: `Companies/CC/LotMoveKeys/${d2}`, get: async () => ({ exists: false }) };
        if (c2 === 'InventoryLots') return { id: 'LOT_1', path: 'Companies/CC/InventoryLots/LOT_1', get: async () => ({ exists: true, id: 'LOT_1', data: () => curLot }) };
        if (c2 === 'Inventory_Transactions') return { id: 'IT_1', path: 'Companies/CC/Inventory_Transactions/IT_1' };
        if (c2 === 'LotMovements') return { id: 'LM_1', path: 'Companies/CC/LotMovements/LM_1' };
        return { id: 'doc1', path: 'p', collection: () => ({ doc: () => ({ id: 'I1', path: 'p', get: async () => ({ exists: true, data: () => curItem }) }) }) };
      }, where: () => ({ where: () => ({ where: () => ({ where: () => ({ limit: () => ({ get: async () => ({ docs: [{ id: 'LOT_1', data: () => curLot }] }) }) }) }) }) }) }) }) }),
      runTransaction: async (cb: any) => {
        const next = chain.then(async () => cb({
          get: async (r: any) => r.get ? r.get() : { exists: false },
          update: (r: any, d: any) => {
            if (r?.path?.includes('InventoryLots') && d.lot_remaining_qty !== undefined) curLot = { ...curLot, lot_remaining_qty: d.lot_remaining_qty };
            if (r?.path?.includes('Items') && d.lot_assigned_qty !== undefined) curItem = { ...curItem, lot_assigned_qty: d.lot_assigned_qty };
          },
          set: () => {},
        }));
        chain = next.catch(() => {});
        return next;
      },
    };
    const p1 = releaseOut(dbSim, actor, 'LOT_1', { qty: 3, purpose: 'DISPOSAL', reason: '1차', idem_key: 'k_tx1_12345678901' }, nowMs);
    const p2 = releaseOut(dbSim, actor, 'LOT_1', { qty: 3, purpose: 'DISPOSAL', reason: '2차', idem_key: 'k_tx2_12345678901' }, nowMs);
    const results = await Promise.allSettled([p1, p2]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter(r => r.status === 'rejected')).toHaveLength(1);
  });
});
