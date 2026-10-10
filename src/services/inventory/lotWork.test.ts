import { describe, it, expect } from 'vitest';
import { requestHash, readMoveKey, writeMoveKey, loadItem, runLotWork } from './lotWork';
import { LotGuardError } from '@/lib/inventory/lots/lotGuard';

describe('lotWork service components', () => {
  it('1. requestHash: 키 순서 무관 및 idem_key 제외', () => {
    const body1 = { a: 1, b: 2, idem_key: 'key1' };
    const body2 = { b: 2, a: 1, idem_key: 'key2' };
    expect(requestHash(body1)).toBe(requestHash(body2));
  });

  it('2. readMoveKey 세 갈래: replay true, conflict 409, 미존재', async () => {
    const mockRef = { id: 'k1' };
    const db = {
      collection: () => ({
        doc: () => ({
          collection: () => ({
            doc: () => mockRef,
          }),
        }),
      }),
    };

    // replay true
    const txReplay = {
      get: async () => ({
        exists: true,
        data: () => ({ op: 'ASSIGN', request_hash: 'h1', result: { ok: true } }),
      }),
    };
    const resReplay = await readMoveKey(txReplay, db, 'CC', 'ASSIGN', 'k1', 'h1');
    expect(resReplay.replay).toBe(true);
    if (resReplay.replay) {
      expect(resReplay.result).toEqual({ ok: true });
    }

    // conflict 409
    const txConflict = {
      get: async () => ({
        exists: true,
        data: () => ({ op: 'ASSIGN', request_hash: 'diff_hash', result: { ok: true } }),
      }),
    };
    await expect(readMoveKey(txConflict, db, 'CC', 'ASSIGN', 'k1', 'h1')).rejects.toThrow('IDEMPOTENCY_CONFLICT');

    // 미존재
    const txNotFound = {
      get: async () => ({ exists: false }),
    };
    const resNotFound = await readMoveKey(txNotFound, db, 'CC', 'ASSIGN', 'k1', 'h1');
    expect(resNotFound.replay).toBe(false);
    if (!resNotFound.replay) {
      expect(resNotFound.ref).toBe(mockRef);
    }
  });

  it('3. writeMoveKey: 정상 set 기록', () => {
    const writes: any[] = [];
    const tx = {
      set: (ref: any, data: any) => writes.push({ ref, data }),
    };
    writeMoveKey(tx, { id: 'k1' }, 'ASSIGN', 'hash123', { success: true }, 1000);
    expect(writes).toHaveLength(1);
    expect(writes[0].data.op).toBe('ASSIGN');
    expect(writes[0].data.request_hash).toBe('hash123');
    expect(writes[0].data.result).toEqual({ success: true });
    expect(writes[0].data.created_at instanceof Date).toBe(true);
  });

  it('4. loadItem: 타 회사 404, 없는 품목 404, 정상 로드', async () => {
    const makeDb = (itemData: any, exists = true) => ({
      collection: () => ({
        doc: () => ({
          collection: () => ({
            doc: () => ({
              collection: () => ({
                doc: () => ({ id: 'I1', exists, data: () => itemData }),
              }),
            }),
          }),
        }),
      }),
    });

    const tx = { get: async (ref: any) => ref };

    // 없는 품목
    const dbNotExists = makeDb(null, false);
    await expect(loadItem(tx, dbNotExists, 'CC', 'W1', 'I1')).rejects.toThrow('ITEM_NOT_FOUND');

    // 타 회사 품목
    const dbOtherCc = makeDb({ company_code: 'OTHER' });
    await expect(loadItem(tx, dbOtherCc, 'CC', 'W1', 'I1')).rejects.toThrow('ITEM_NOT_FOUND');

    // 정상
    const dbOk = makeDb({ company_code: 'CC', item_name: 'Item1' });
    const { item } = await loadItem(tx, dbOk, 'CC', 'W1', 'I1');
    expect(item.item_name).toBe('Item1');
  });

  it('5. runLotWork: LOT_COUNTER_MISMATCH 발생 시 mark된 품목에 mismatch 기록 후 재던짐', async () => {
    const writes: any[] = [];
    let itemState: any = {
      quantity: 10,
      lot_assigned_qty: 10,
      lot_counter_mismatch: false,
    };

    const whereChain = () => ({
      where: whereChain,
      limit: () => ({
        get: async () => ({
          docs: [{ id: 'L1', data: () => ({ lot_scheme: 'V2', lot_remaining_qty: 20, is_open: true }) }],
        }),
      }),
    });

    const itemRef = {
      get: async () => ({
        exists: true,
        data: () => itemState,
      }),
    };

    const mockDb = {
      collection: () => ({
        doc: () => ({
          collection: (colName: string) => {
            if (colName === 'InventoryLots') {
              return { where: whereChain };
            }
            return {
              doc: () => ({
                collection: () => ({
                  doc: () => itemRef,
                }),
              }),
            };
          },
        }),
      }),
      runTransaction: async (cb: any) => {
        const tx = {
          get: async (ref: any) => {
            if (ref && (ref.where || ref.limit)) {
              return { docs: [{ id: 'L1', data: () => ({ lot_scheme: 'V2', lot_remaining_qty: 20, is_open: true }) }] };
            }
            if (ref && ref.get) return ref.get();
            return { exists: true, data: () => itemState };
          },
          update: (ref: any, data: any) => {
            writes.push({ ref, data });
            itemState = { ...itemState, ...data };
          },
        };
        return cb(tx);
      },
    };

    // runLotWork executing fn that throws LOT_COUNTER_MISMATCH
    await expect(
      runLotWork(mockDb, 'CC', async (_tx, mark) => {
        mark('W1', 'I1');
        throw new LotGuardError('LOT_COUNTER_MISMATCH', 409);
      })
    ).rejects.toThrow('LOT_COUNTER_MISMATCH');

    // Should have triggered markLotMismatchInTx update
    expect(writes.some((w) => w.data.lot_counter_mismatch === true)).toBe(true);

    // If item already had lot_counter_mismatch: true, write 0
    writes.length = 0;
    await expect(
      runLotWork(mockDb, 'CC', async (_tx, mark) => {
        mark('W1', 'I1');
        throw new LotGuardError('LOT_COUNTER_MISMATCH', 409);
      })
    ).rejects.toThrow('LOT_COUNTER_MISMATCH');
    expect(writes).toHaveLength(0);
  });
});
