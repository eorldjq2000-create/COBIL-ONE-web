import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'SENTINEL_TS'), arrayUnion: vi.fn((elem) => ({ _methodName: 'arrayUnion', elements: [elem] })) },
  Timestamp: { now: vi.fn(() => 'SENTINEL_TS') },
}));

import { POST } from './route';
interface WriteOp { op: 'update' | 'set' | 'create'; path: string; data: Record<string, unknown>; }

const mkItem = (qty: number, status: string): WriteOp => ({
  op: 'update', path: 'Companies/COMP-A/Lists/list-1/Items/item-1', data: { quantity: qty, status, updated_at: 'SENTINEL_TS' },
});
const mkTx = (type: string, qty: number, prev: number, next: number, extra: Record<string, unknown> = {}): WriteOp => ({
  op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/tx-mock-id',
  data: {
    company_code: 'COMP-A', item_id: 'item-1', item_name: '바코드자재', list_id: 'list-1',
    type, quantity: qty, previous_quantity: prev, new_quantity: next,
    created_at: 'SENTINEL_TS', created_by: 'user-1', user_name: '테스터', memo: null, serials: [], branch_uid: 'HQ', ...extra,
  },
});

const mkLedger = (serial: string, status: string, action: string): WriteOp => ({
  op: 'set', path: `Companies/COMP-A/SerialLedger/item-1__${serial}`,
  data: {
    item_id: 'item-1', serial, status, warehouse_id: 'list-1', list_id: 'list-1',
    updated_at: 'SENTINEL_TS', history: { _methodName: 'arrayUnion', elements: [{ at: 'SENTINEL_TS', action, ref: 'list-1', by: 'user-1' }] } as any,
  },
});

describe('POST /api/warehouse/barcode — Golden Tests', () => {
  let itemDocData: Record<string, unknown>;
  let writes: WriteOp[];
  const serialMap = new Map<string, any>();

  beforeEach(() => {
    vi.clearAllMocks();
    writes = [];
    serialMap.clear();
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-1', userData: { company_code: 'COMP-A', user_name: '테스터', role: 'staff' } });
    mocks.checkWritePermission.mockResolvedValue(true);

    const adminDb = {
      collection: vi.fn((c1: string) => ({
        doc: vi.fn((d1: string) => ({
          collection: vi.fn((c2: string) => ({
            doc: vi.fn((d2?: string) => {
              if (c2 === 'Lists') {
                return {
                  collection: vi.fn((c3: string) => ({
                    doc: vi.fn((d3: string) => ({
                      path: `${c1}/${d1}/${c2}/${d2}/${c3}/${d3}`,
                      collection: vi.fn((c4: string) => ({
                        doc: vi.fn((d4: string) => ({ path: `${c1}/${d1}/${c2}/${d2}/${c3}/${d3}/${c4}/${d4}` })),
                        limit: vi.fn(() => ({ empty: true, size: 0, docs: [] })),
                      })),
                    })),
                  })),
                };
              }
              const txId = d2 || 'tx-mock-id';
              return { id: txId, path: `${c1}/${d1}/${c2}/${txId}`, get: vi.fn(async () => ({ exists: false, data: () => ({}) })) };
            }),
          })),
        })),
      })),
      runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb({
        get: vi.fn(async (ref?: any) => {
          if (ref?.empty !== undefined || ref?._isQuery) {
            return { empty: true, size: 0, docs: [] };
          }
          if (ref?.path && ref.path.includes('/Serials/')) {
            const data = serialMap.get(ref.path);
            return { exists: Boolean(data), data: () => data };
          }
          return { exists: Boolean(itemDocData), data: () => itemDocData };
        }),
        update: vi.fn((ref: { path: string }, data: any) => {
          writes.push({ op: 'update', path: ref.path, data });
          if (ref.path.includes('/Serials/')) serialMap.set(ref.path, { ...(serialMap.get(ref.path) || {}), ...data });
        }),
        set: vi.fn((ref: { path: string }, data: any) => {
          writes.push({ op: 'set', path: ref.path, data });
          if (ref.path.includes('/Serials/')) serialMap.set(ref.path, data);
        }),
      })),
    };
    mocks.getAdminDb.mockReturnValue(adminDb);
  });

  const sendReq = (body: Record<string, unknown>) =>
    POST(new NextRequest('http://localhost:3000/api/warehouse/barcode', { method: 'POST', body: JSON.stringify(body) }));

  it('입고 +5 (재고 10, 안전 8)', async () => {
    itemDocData = { item_name: '바코드자재', quantity: 10, safety_stock: 8 };
    const res = await sendReq({ listId: 'list-1', scannedItem: { id: 'item-1', item_name: '바코드자재' }, actionType: 'add', qty: 5, userName: '테스터' });
    expect(res.status).toBe(200);
    expect(writes).toEqual([mkItem(15, '정상'), mkTx('IN', 5, 10, 15)]);
  });

  it('출고 −3 (재고 10, 안전 8 → 알람 교차)', async () => {
    itemDocData = { item_name: '바코드자재', quantity: 10, safety_stock: 8 };
    const res = await sendReq({ listId: 'list-1', scannedItem: { id: 'item-1', item_name: '바코드자재' }, actionType: 'subtract', qty: 3, userName: '테스터' });
    expect(res.status).toBe(200);
    expect(writes).toEqual([
      mkItem(7, '부족'),
      mkTx('OUT', 3, 10, 7, {
        is_alarm: true, alarm_type: 'LOW_STOCK', is_read: false,
        alarm_message: '바코드자재 재고 부족: 7개 (안전재고 8개)',
      }),
    ]);
  });

  it('품절 교차 (재고 2 → 0)', async () => {
    itemDocData = { item_name: '바코드자재', quantity: 2, safety_stock: 8 };
    const res = await sendReq({ listId: 'list-1', scannedItem: { id: 'item-1', item_name: '바코드자재' }, actionType: 'subtract', qty: 2, userName: '테스터' });
    expect(res.status).toBe(200);
    expect(writes).toEqual([
      mkItem(0, '품절'),
      mkTx('OUT', 2, 2, 0, { is_alarm: true, alarm_type: 'LOW_STOCK', is_read: false, alarm_message: '바코드자재 품절' }),
    ]);
  });

  it('음수 허용 (override + reason)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user-1',
      userData: { company_code: 'COMP-A', user_name: '테스터', role: 'master' },
    });
    itemDocData = { item_name: '바코드자재', quantity: 2, safety_stock: 8 };
    const res = await sendReq({
      listId: 'list-1', scannedItem: { id: 'item-1', item_name: '바코드자재' }, actionType: 'subtract', qty: 5,
      userName: '테스터', allow_negative: true, reason_code: 'DAMAGE',
    });
    expect(res.status).toBe(200);
    expect(writes).toEqual([
      mkItem(-3, '품절'),
      mkTx('OUT', 5, 2, -3, {
        is_alarm: true, alarm_type: 'LOW_STOCK', is_read: false,
        alarm_message: '바코드자재 품절', reason_code: 'DAMAGE', negative_override: true,
      }),
    ]);
  });

  it('보류 있는 품목 가용 초과 출고 → 거절·쓰기 0', async () => {
    itemDocData = { item_name: '바코드자재', quantity: 10, qc_hold_qty: 5, safety_stock: 8 };
    const res = await sendReq({ listId: 'list-1', scannedItem: { id: 'item-1', item_name: '바코드자재' }, actionType: 'subtract', qty: 8 });
    expect(res.status).toBe(409);
    expect(writes).toEqual([]);
  });

  it('안전재고 없음 (→10 기본)', async () => {
    itemDocData = { item_name: '바코드자재', quantity: 12 };
    const res = await sendReq({ listId: 'list-1', scannedItem: { id: 'item-1', item_name: '바코드자재' }, actionType: 'subtract', qty: 3, userName: '테스터' });
    expect(res.status).toBe(200);
    expect(writes).toEqual([
      mkItem(9, '부족'),
      mkTx('OUT', 3, 12, 9, {
        is_alarm: true, alarm_type: 'LOW_STOCK', is_read: false,
        alarm_message: '바코드자재 재고 부족: 9개 (안전재고 10개)',
      }),
    ]);
  });

  it('바코드: 시리얼 포함 입고 및 출고', async () => {
    itemDocData = { item_name: '바코드자재', quantity: 10, safety_stock: 8 };
    const inRes = await sendReq({
      listId: 'list-1', scannedItem: { id: 'item-1', item_name: '바코드자재' }, actionType: 'add', qty: 2,
      userName: '테스터', serialsToAdd: ['SN-01', 'SN-02'],
    });
    expect(inRes.status).toBe(200);
    expect(writes).toEqual([
      mkItem(12, '정상'),
      mkTx('IN', 2, 10, 12, { serials: ['SN-01', 'SN-02'] }),
      { op: 'set', path: 'Companies/COMP-A/Lists/list-1/Items/item-1/Serials/SN-01', data: { serial_number: 'SN-01', status: 'IN', created_at: 'SENTINEL_TS', created_by: 'user-1' } },
      mkLedger('SN-01', 'IN', 'RECEIVED'),
      { op: 'set', path: 'Companies/COMP-A/Lists/list-1/Items/item-1/Serials/SN-02', data: { serial_number: 'SN-02', status: 'IN', created_at: 'SENTINEL_TS', created_by: 'user-1' } },
      mkLedger('SN-02', 'IN', 'RECEIVED'),
    ]);

    writes = [];
    itemDocData = { item_name: '바코드자재', quantity: 10, safety_stock: 8 };
    const outRes = await sendReq({
      listId: 'list-1', scannedItem: { id: 'item-1', item_name: '바코드자재' }, actionType: 'subtract', qty: 1,
      userName: '테스터', selectedSerialsToSubtract: ['SN-01'],
    });
    expect(outRes.status).toBe(200);
    expect(writes).toEqual([
      mkItem(9, '정상'),
      mkTx('OUT', 1, 10, 9, { serials: ['SN-01'] }),
      { op: 'update', path: 'Companies/COMP-A/Lists/list-1/Items/item-1/Serials/SN-01', data: { status: 'OUT', updated_at: 'SENTINEL_TS', updated_by: 'user-1' } },
      mkLedger('SN-01', 'OUT', 'OUT'),
    ]);
  });
});
