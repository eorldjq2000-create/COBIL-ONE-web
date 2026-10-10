import { describe, it, expect } from 'vitest';
import { migrateLot } from './lotMigrate';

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
                        ? [{ id: store.lot.id || 'OLD_1', data: () => store.lot }]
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

describe('lotMigrate service', () => {
  const actor = { uid: 'u1', role: 'admin', company_code: 'CC', name: 'Tester', rank: 'Staff', branch_code: 'HQ', userData: {} };
  const baseLegacyLot = {
    id: 'OLD_1',
    warehouse_id: 'W1',
    inventory_item_id: 'I1',
    lot_number: 'LEGACY-LOT-01',
    quantity: 20,
    hold_qty: 0,
    quality_status: 'RELEASED',
  };
  const baseItem = { quantity: 100, lot_assigned_qty: 0, lot_legacy_open: 2, lot_tracked: true, company_code: 'CC' };
  const nowMs = new Date('2026-10-10T12:00:00+09:00').getTime();

  it('1. 정상: 옛 LOT -> V2 필드 생성, lot_legacy_open -1, 번호 유지', async () => {
    const writes: any[] = [];
    const db = createMockDb({ item: { ...baseItem }, lot: { ...baseLegacyLot }, keys: new Map() }, writes);
    const body = { lot_remaining_qty: 15, expiration_date: '2026-12-31', reason: '구버전 이관', idem_key: 'k_mig_1234567890123' };

    const res = await migrateLot(db, actor, 'OLD_1', body, nowMs);
    expect(res.lot_id).toBe('OLD_1');
    expect(res.legacy_open).toBe(1);

    const lotUp = writes.find((w) => w.type === 'update' && w.ref?.id === 'OLD_1');
    expect(lotUp?.data.lot_scheme).toBe('V2');
    expect(lotUp?.data.lot_remaining_qty).toBe(15);
    expect(lotUp?.data.is_open).toBe(true);
    expect(lotUp?.data.inbound_kind).toBe('MIGRATE');
    expect(lotUp?.data.expiration_date).toBe('2026-12-31');

    const itemUp = writes.find((w) => w.type === 'update' && w.ref?.id === 'I1');
    expect(itemUp?.data.lot_legacy_open).toBe(1);
    expect(itemUp?.data.lot_assigned_qty).toBe(15);
  });

  it('2. 남은 수량 0으로 이관 -> is_open:false', async () => {
    const writes: any[] = [];
    const db = createMockDb({ item: { ...baseItem }, lot: { ...baseLegacyLot }, keys: new Map() }, writes);
    const body = { lot_remaining_qty: 0, reason: '잔량0이관', idem_key: 'k_mig_zero_1234567' };

    const res = await migrateLot(db, actor, 'OLD_1', body, nowMs);
    expect(res.legacy_open).toBe(1);

    const lotUp = writes.find((w) => w.type === 'update' && w.ref?.id === 'OLD_1');
    expect(lotUp?.data.lot_remaining_qty).toBe(0);
    expect(lotUp?.data.is_open).toBe(false);
  });

  it('3. 경계: A + 수량 <= Q OK, +1 시 409 LOT_ASSIGN_REQUIRED', async () => {
    const item = { ...baseItem, quantity: 20, lot_assigned_qty: 0 };
    const dbOk = createMockDb({ item, lot: { ...baseLegacyLot }, keys: new Map() });
    await expect(migrateLot(dbOk, actor, 'OLD_1', { lot_remaining_qty: 20, reason: '한도', idem_key: 'k_mig_lim_1234567' }, nowMs)).resolves.toBeDefined();

    const dbOver = createMockDb({ item, lot: { ...baseLegacyLot }, keys: new Map() });
    await expect(migrateLot(dbOver, actor, 'OLD_1', { lot_remaining_qty: 21, reason: '초과', idem_key: 'k_mig_over_123456' }, nowMs)).rejects.toThrow('LOT_ASSIGN_REQUIRED');
  });

  it('4. 이미 V2 409 LOT_ALREADY_V2, 보류 > 새 잔량 409 LOT_HELD', async () => {
    const v2Lot = { ...baseLegacyLot, lot_scheme: 'V2' };
    const dbV2 = createMockDb({ item: { ...baseItem }, lot: v2Lot, keys: new Map() });
    await expect(migrateLot(dbV2, actor, 'OLD_1', { lot_remaining_qty: 10, reason: '이관', idem_key: 'k_v2_1234567890123' }, nowMs)).rejects.toThrow('LOT_ALREADY_V2');

    const heldLot = { ...baseLegacyLot, hold_qty: 10 };
    const dbHeld = createMockDb({ item: { ...baseItem }, lot: heldLot, keys: new Map() });
    await expect(migrateLot(dbHeld, actor, 'OLD_1', { lot_remaining_qty: 5, reason: '보류초과', idem_key: 'k_held_12345678901' }, nowMs)).rejects.toThrow('LOT_HELD');
  });

  it('5. 식품 + 소비기한 둘 다 없음 400 FOOD_EXPIRY_REQUIRED, 형식 오류 400', async () => {
    const foodItem = { ...baseItem, is_food: true };
    const dbFood = createMockDb({ item: foodItem, lot: { ...baseLegacyLot }, keys: new Map() });
    await expect(migrateLot(dbFood, actor, 'OLD_1', { lot_remaining_qty: 5, reason: '식품기한누락', idem_key: 'k_fd_1234567890123' }, nowMs)).rejects.toThrow('FOOD_EXPIRY_REQUIRED');

    const dbFormat = createMockDb({ item: { ...baseItem }, lot: { ...baseLegacyLot }, keys: new Map() });
    await expect(migrateLot(dbFormat, actor, 'OLD_1', { lot_remaining_qty: 5, expiration_date: '2026-02-30', reason: '잘못된날짜', idem_key: 'k_fmt1_1234567890' }, nowMs)).rejects.toThrow('LOT_DATE_FORMAT_INVALID');
    await expect(migrateLot(dbFormat, actor, 'OLD_1', { lot_remaining_qty: 5, expiration_date: '20261010', reason: '잘못된형식', idem_key: 'k_fmt2_1234567890' }, nowMs)).rejects.toThrow('LOT_DATE_FORMAT_INVALID');
  });

  it('6. lot_legacy_open이 0이어도 음수가 되지 않음', async () => {
    const writes: any[] = [];
    const itemZero = { ...baseItem, lot_legacy_open: 0 };
    const db = createMockDb({ item: itemZero, lot: { ...baseLegacyLot }, keys: new Map() }, writes);
    const res = await migrateLot(db, actor, 'OLD_1', { lot_remaining_qty: 5, reason: '이관', idem_key: 'k_zero_1234567890' }, nowMs);
    expect(res.legacy_open).toBe(0);
    const itemUp = writes.find((w) => w.type === 'update' && w.ref?.id === 'I1');
    expect(itemUp?.data.lot_legacy_open).toBe(0);
  });

  it('7. 멱등성 및 다른 회사 404', async () => {
    const writes: any[] = [];
    const keysMap = new Map();
    const db = createMockDb({ item: { ...baseItem }, lot: { ...baseLegacyLot }, keys: keysMap }, writes);
    const body = { lot_remaining_qty: 10, reason: '멱등테스트', idem_key: 'k_idem_mig_123456' };

    const res1 = await migrateLot(db, actor, 'OLD_1', body, nowMs);
    const keyWrite = writes.find((w) => w.type === 'set' && w.data.op === 'MIGRATE');
    keysMap.set('k_idem_mig_123456', keyWrite.data);

    writes.length = 0;
    const res2 = await migrateLot(db, actor, 'OLD_1', body, nowMs);
    expect(res2).toEqual(res1);
    expect(writes).toHaveLength(0);

    const dbOther = createMockDb({ item: { ...baseItem, company_code: 'OTHER' }, lot: { ...baseLegacyLot }, keys: new Map() });
    await expect(migrateLot(dbOther, actor, 'OLD_1', body, nowMs)).rejects.toThrow('ITEM_NOT_FOUND');
  });
});
