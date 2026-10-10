import { describe, it, expect } from 'vitest';
import { adjustLot } from './lotAdjust';

function createMockDb(store: { item?: any; lot?: any; keys?: Map<string, any> }, writes: any[] = []) {
  return {
    collection: (_c1: string) => ({
      doc: (_d1: string) => ({
        collection: (c2: string) => ({
          doc: (d2: string) => ({
            collection: (c3: string) => ({
              doc: (d3: string) => ({
                id: d3,
                path: `Companies/CC/Lists/${d2}/Items/${d3}`,
                parent: { id: c3, parent: { id: d2 } },
                get: async () => ({ exists: Boolean(store.item), data: () => store.item }),
              }),
            }),
            id: d2,
            path: `Companies/CC/${c2}/${d2}`,
            get: async () => {
              if (c2 === 'LotMoveKeys') {
                const hasKey = store.keys?.has(d2);
                return { exists: Boolean(hasKey), data: () => store.keys?.get(d2) };
              }
              return { exists: Boolean(store.lot), data: () => store.lot };
            },
          }),
          where: () => ({
            where: () => ({
              where: () => ({
                where: () => ({
                  limit: () => ({
                    get: async () => ({
                      docs: store.lot && store.lot.lot_scheme === 'V2' && store.lot.is_open !== false
                        ? [{ id: store.lot.id || 'LOT_1', data: () => store.lot }]
                        : [],
                    }),
                  }),
                }),
              }),
            }),
          }),
        }),
      }),
    }),
    runTransaction: async (cb: any) => {
      let writesStarted = false;
      const tx = {
        get: async (ref: any) => {
          if (writesStarted) throw new Error('READ_AFTER_WRITE');
          return ref.get();
        },
        update: (ref: any, data: any) => {
          writesStarted = true;
          writes.push({ type: 'update', ref, data });
        },
        set: (ref: any, data: any) => {
          writesStarted = true;
          writes.push({ type: 'set', ref, data });
        },
      };
      return cb(tx);
    },
  };
}

describe('lotAdjust service', () => {
  const masterActor = { uid: 'm1', role: 'master', company_code: 'CC', name: 'Master', rank: 'CEO', branch_code: 'HQ', userData: {} };
  const staffActor = { uid: 's1', role: 'staff', company_code: 'CC', name: 'Staff', rank: 'Staff', branch_code: 'HQ', userData: {} };
  const nowMs = new Date('2026-10-10T12:00:00+09:00').getTime();

  it('1. 권한 검사: 일반 직원 직접 호출 시 403 LOT_PERMISSION_DENIED', async () => {
    const db = createMockDb({});
    await expect(
      adjustLot(db, staffActor, 'LOT_1', { new_lot_remaining_qty: 10, reason: '조정', idem_key: 'key_1234567890123456' }, nowMs)
    ).rejects.toThrow('LOT_PERMISSION_DENIED');
  });

  it('2. 정상 증가(A+Δ <= Q) 및 정상 감소(A-Δ): 품목 quantity 변화 0, 이동 기록에 reason', async () => {
    const writes: any[] = [];
    const baseLot = { id: 'LOT_1', warehouse_id: 'W1', inventory_item_id: 'I1', lot_scheme: 'V2', lot_remaining_qty: 10, is_open: true };
    const baseItem = { quantity: 50, lot_assigned_qty: 10, lot_tracked: true, company_code: 'CC' };
    const db = createMockDb({ item: baseItem, lot: baseLot, keys: new Map() }, writes);

    const resInc = await adjustLot(db, masterActor, 'LOT_1', { new_lot_remaining_qty: 15, reason: '실사 증가', idem_key: 'k_inc_1234567890123' }, nowMs);
    expect(resInc.lot_remaining_qty).toBe(15);
    expect(resInc.unassigned).toBe(35);

    const mvInc = writes.find((w) => w.type === 'set' && w.data.type === 'ADJUST');
    expect(mvInc?.data.reason).toBe('실사 증가');

    writes.length = 0;
    const dbDec = createMockDb({ item: { ...baseItem, lot_assigned_qty: 15 }, lot: { ...baseLot, lot_remaining_qty: 15 }, keys: new Map() }, writes);
    const resDec = await adjustLot(dbDec, masterActor, 'LOT_1', { new_lot_remaining_qty: 10, reason: '실사 감소', idem_key: 'k_dec_1234567890123' }, nowMs);
    expect(resDec.lot_remaining_qty).toBe(10);
    expect(resDec.unassigned).toBe(40);
  });

  it('3. 경계: 증가로 A = Q OK, A = Q+1 409 LOT_ASSIGN_REQUIRED', async () => {
    const lot = { id: 'LOT_1', warehouse_id: 'W1', inventory_item_id: 'I1', lot_scheme: 'V2', lot_remaining_qty: 10, is_open: true };
    const item = { quantity: 20, lot_assigned_qty: 10, lot_tracked: true, company_code: 'CC' };
    const dbOk = createMockDb({ item, lot, keys: new Map() });
    await expect(adjustLot(dbOk, masterActor, 'LOT_1', { new_lot_remaining_qty: 20, reason: '최대할당', idem_key: 'k_ok_12345678901234' }, nowMs)).resolves.toBeDefined();

    const dbOver = createMockDb({ item, lot, keys: new Map() });
    await expect(adjustLot(dbOver, masterActor, 'LOT_1', { new_lot_remaining_qty: 21, reason: '초과할당', idem_key: 'k_ov_12345678901234' }, nowMs)).rejects.toThrow('LOT_ASSIGN_REQUIRED');
  });

  it('4. 감소로 잔량 0 -> is_open:false 및 다시 증가시키면 is_open:true', async () => {
    const writes: any[] = [];
    const lot = { id: 'LOT_1', warehouse_id: 'W1', inventory_item_id: 'I1', lot_scheme: 'V2', lot_remaining_qty: 10, is_open: true };
    const item = { quantity: 20, lot_assigned_qty: 10, lot_tracked: true, company_code: 'CC' };
    const dbZero = createMockDb({ item, lot, keys: new Map() }, writes);

    await adjustLot(dbZero, masterActor, 'LOT_1', { new_lot_remaining_qty: 0, reason: '전량소진', idem_key: 'k_z_123456789012345' }, nowMs);
    const lotUpdateZero = writes.find((w) => w.type === 'update' && w.ref?.id === 'LOT_1');
    expect(lotUpdateZero?.data.lot_remaining_qty).toBe(0);
    expect(lotUpdateZero?.data.is_open).toBe(false);

    writes.length = 0;
    const closedLot = { ...lot, lot_remaining_qty: 0, is_open: false };
    const dbReopen = createMockDb({ item: { ...item, lot_assigned_qty: 0 }, lot: closedLot, keys: new Map() }, writes);
    await adjustLot(dbReopen, masterActor, 'LOT_1', { new_lot_remaining_qty: 5, reason: '재입고조정', idem_key: 'k_re_12345678901234' }, nowMs);
    const lotUpdateReopen = writes.find((w) => w.type === 'update' && w.ref?.id === 'LOT_1');
    expect(lotUpdateReopen?.data.lot_remaining_qty).toBe(5);
    expect(lotUpdateReopen?.data.is_open).toBe(true);
  });

  it('5. 보류 > 새 잔량: 보류 및 qc_hold_qty가 새 잔량으로 축소', async () => {
    const writes: any[] = [];
    const lot = { id: 'LOT_1', warehouse_id: 'W1', inventory_item_id: 'I1', lot_scheme: 'V2', lot_remaining_qty: 20, hold_qty: 15, is_open: true };
    const item = { quantity: 50, lot_assigned_qty: 20, qc_hold_qty: 15, lot_tracked: true, company_code: 'CC' };
    const db = createMockDb({ item, lot, keys: new Map() }, writes);

    await adjustLot(db, masterActor, 'LOT_1', { new_lot_remaining_qty: 10, reason: '보류축소', idem_key: 'k_hold_123456789012' }, nowMs);
    const lotUp = writes.find((w) => w.type === 'update' && w.ref?.id === 'LOT_1');
    expect(lotUp?.data.hold_qty).toBe(10);
    const itemUp = writes.find((w) => w.type === 'update' && w.ref?.id === 'I1');
    expect(itemUp?.data.qc_hold_qty).toBe(10);
  });

  it('6. 에러 케이스: 만료 식품 LOT 감소 409 LOT_EXPIRED_FOOD, new==현재 400 NO_CHANGE, 옛 LOT·없는 LOT', async () => {
    const expFoodLot = { id: 'LOT_1', warehouse_id: 'W1', inventory_item_id: 'I1', lot_scheme: 'V2', lot_remaining_qty: 10, expiration_date: '2026-09-01', is_open: true };
    const foodItem = { quantity: 50, lot_assigned_qty: 10, is_food: true, lot_tracked: true, company_code: 'CC' };
    const dbFood = createMockDb({ item: foodItem, lot: expFoodLot, keys: new Map() });
    await expect(adjustLot(dbFood, masterActor, 'LOT_1', { new_lot_remaining_qty: 5, reason: '만료식품감소시도', idem_key: 'k_f_123456789012345' }, nowMs)).rejects.toThrow('LOT_EXPIRED_FOOD');

    const lot = { id: 'LOT_1', warehouse_id: 'W1', inventory_item_id: 'I1', lot_scheme: 'V2', lot_remaining_qty: 10, is_open: true };
    const item = { quantity: 50, lot_assigned_qty: 10, lot_tracked: true, company_code: 'CC' };
    const dbSame = createMockDb({ item, lot, keys: new Map() });
    await expect(adjustLot(dbSame, masterActor, 'LOT_1', { new_lot_remaining_qty: 10, reason: '변경없음', idem_key: 'k_same_123456789012' }, nowMs)).rejects.toThrow('NO_CHANGE');

    const dbNotFound = createMockDb({ item, lot: null, keys: new Map() });
    await expect(adjustLot(dbNotFound, masterActor, 'NOT_EXIST', { new_lot_remaining_qty: 5, reason: '없는로트', idem_key: 'k_nf_12345678901234' }, nowMs)).rejects.toThrow('LOT_NOT_FOUND');

    const legacyLot = { id: 'LOT_OLD', warehouse_id: 'W1', inventory_item_id: 'I1', lot_scheme: 'LEGACY', lot_remaining_qty: 10 };
    const dbLegacy = createMockDb({ item, lot: legacyLot, keys: new Map() });
    await expect(adjustLot(dbLegacy, masterActor, 'LOT_OLD', { new_lot_remaining_qty: 5, reason: '옛로트', idem_key: 'k_leg_1234567890123' }, nowMs)).rejects.toThrow('LOT_INVALID');
  });

  it('7. 멱등성: 동일 키 replay, 다른 본문 409', async () => {
    const writes: any[] = [];
    const keysMap = new Map();
    const lot = { id: 'LOT_1', warehouse_id: 'W1', inventory_item_id: 'I1', lot_scheme: 'V2', lot_remaining_qty: 10, is_open: true };
    const item = { quantity: 50, lot_assigned_qty: 10, lot_tracked: true, company_code: 'CC' };
    const db = createMockDb({ item, lot, keys: keysMap }, writes);

    const body1 = { new_lot_remaining_qty: 15, reason: '조정1', idem_key: 'k_idem_adjust_1234' };
    const res1 = await adjustLot(db, masterActor, 'LOT_1', body1, nowMs);

    const keyWrite = writes.find((w) => w.type === 'set' && w.data.op === 'ADJUST');
    keysMap.set('k_idem_adjust_1234', keyWrite.data);

    writes.length = 0;
    const res2 = await adjustLot(db, masterActor, 'LOT_1', body1, nowMs);
    expect(res2).toEqual(res1);
    expect(writes).toHaveLength(0);

    const bodyDiff = { ...body1, new_lot_remaining_qty: 20 };
    await expect(adjustLot(db, masterActor, 'LOT_1', bodyDiff, nowMs)).rejects.toThrow('IDEMPOTENCY_CONFLICT');
  });
});
