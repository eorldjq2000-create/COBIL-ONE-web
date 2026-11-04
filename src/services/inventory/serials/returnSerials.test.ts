import { describe, it, expect, vi, beforeEach } from 'vitest';
import { applyReturnSerialsInTx } from './returnSerials';

describe('applyReturnSerialsInTx', () => {
  let mockDb: any;
  let mockTx: any;
  const store = new Map<string, any>();

  beforeEach(() => {
    store.clear();
    mockTx = {
      get: vi.fn(async (ref: any) => {
        const data = store.get(ref.path);
        return { exists: Boolean(data), data: () => data };
      }),
      set: vi.fn((ref: any, data: any) => {
        const cur = store.get(ref.path) || {};
        store.set(ref.path, { ...cur, ...data });
      }),
    };

    mockDb = {
      collection: vi.fn((c1: string) => ({
        doc: vi.fn((d1: string) => ({
          collection: vi.fn((c2: string) => ({
            doc: vi.fn((d2: string) => ({
              path: `${c1}/${d1}/${c2}/${d2}`,
              collection: vi.fn((c3: string) => ({
                doc: vi.fn((d3: string) => ({
                  path: `${c1}/${d1}/${c2}/${d2}/${c3}/${d3}`,
                  collection: vi.fn((c4: string) => ({
                    doc: vi.fn((d4: string) => ({ path: `${c1}/${d1}/${c2}/${d2}/${c3}/${d3}/${c4}/${d4}` })),
                  })),
                })),
              })),
            })),
          })),
        })),
      })),
    };
  });

  it('반품 접수 시(restock: false) 시리얼이 RETURNED 상태로 변경되고 이력이 추가된다', async () => {
    store.set('Companies/COMP_A/SerialLedger/ITEM_1__SN-100', {
      status: 'SHIPPED',
      item_id: 'ITEM_1',
      serial: 'SN-100',
    });

    await applyReturnSerialsInTx(
      mockTx, mockDb, 'COMP_A',
      [{ item_id: 'ITEM_1', serials: ['SN-100'] }],
      false,
      { returnId: 'SR_001', shipmentId: 'SHP_001', uid: 'user1', reasonCode: 'DEFECT' }
    );

    const doc = store.get('Companies/COMP_A/SerialLedger/ITEM_1__SN-100');
    expect(doc.status).toBe('RETURNED');
    expect(doc.history[0].action).toBe('RETURNED');
    expect(doc.history[0].ref).toBe('SR_001');
    expect(doc.history[0].memo).toBe('DEFECT');
  });

  it('재입고 반품 시(restock: true) 시리얼이 IN 상태로 복구된다', async () => {
    store.set('Companies/COMP_A/SerialLedger/ITEM_1__SN-100', {
      status: 'SHIPPED',
      item_id: 'ITEM_1',
      serial: 'SN-100',
    });

    await applyReturnSerialsInTx(
      mockTx, mockDb, 'COMP_A',
      [{ item_id: 'ITEM_1', serials: ['SN-100'], list_id: 'WH_1' }],
      true,
      { returnId: 'SR_002', uid: 'user1', reasonCode: 'CHANGE_OF_MIND' }
    );

    const doc = store.get('Companies/COMP_A/SerialLedger/ITEM_1__SN-100');
    expect(doc.status).toBe('IN');
  });
});
