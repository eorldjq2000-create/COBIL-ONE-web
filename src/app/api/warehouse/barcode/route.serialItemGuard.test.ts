import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  class MockTimestamp {
    seconds = 123456;
    nanoseconds = 0;
    static now() {
      return new MockTimestamp();
    }
  }
  return {
    verifyUser: vi.fn(),
    getAdminDb: vi.fn(),
    checkWritePermission: vi.fn(),
    MockTimestamp,
  };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'server-timestamp'),
    arrayUnion: vi.fn((elem: any) => ({ _methodName: 'arrayUnion', elements: [elem] })),
  },
  Timestamp: mocks.MockTimestamp,
}));

import { POST } from './route';

describe('POST /api/warehouse/barcode — Serial Item Subtract & Warehouse Guard', () => {
  let mockDbState: { itemData: any; writes: { type: string; data?: any }[] };
  const serialStore = new Map<string, any>();

  beforeEach(() => {
    vi.clearAllMocks();
    serialStore.clear();
    mockDbState = {
      itemData: { id: 'item-serial-1', item_name: '시리얼품목', quantity: 10, safety_stock: 5, serial_tracking: true },
      writes: [],
    };

    const makeDoc = (docId?: string): any => ({
      id: docId || 'mock-doc-id',
      collection: (_col: string) => makeCol(),
    });
    const makeCol = (): any => ({
      doc: (docId?: string) => makeDoc(docId),
    });

    const mockAdminDb = {
      collection: vi.fn((_col: string) => makeCol()),
      runTransaction: vi.fn(async (cb: any) => {
        const tx = {
          get: vi.fn(async (ref: any) => {
            if (ref?.id && ref.id !== 'item-serial-1') {
              const serialDoc = serialStore.get(ref.id);
              return {
                exists: Boolean(serialDoc),
                data: () => serialDoc || null,
              };
            }
            return { exists: Boolean(mockDbState.itemData), data: () => mockDbState.itemData };
          }),
          update: vi.fn((_ref: any, data: any) => {
            mockDbState.writes.push({ type: 'update', data });
          }),
          set: vi.fn((_ref: any, data: any) => {
            mockDbState.writes.push({ type: 'set', data });
          }),
        };
        return await cb(tx);
      }),
    };

    mocks.getAdminDb.mockReturnValue(mockAdminDb);
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A', user_name: '테스터', role: 'staff' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  const sendPost = (payload: Record<string, unknown>) =>
    POST(new NextRequest('http://localhost:3000/api/warehouse/barcode', { method: 'POST', body: JSON.stringify(payload) }));

  it('시리얼 품목 출고 시 selectedSerialsToSubtract 없으면 400 + 쓰기 0', async () => {
    const res = await sendPost({
      listId: 'LIST-1',
      scannedItem: { id: 'item-serial-1', item_name: '시리얼품목' },
      actionType: 'subtract',
      qty: 1,
    });

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe('SERIALS_REQUIRED');
    expect(mockDbState.writes).toHaveLength(0);
  });

  it('다른 창고(LIST-OTHER)에 보관된 시리얼 출고 시 409 + 쓰기 0', async () => {
    serialStore.set('item-serial-1__SN-OTHER-WH', {
      serial_number: 'SN-OTHER-WH',
      status: 'IN',
      warehouse_id: 'LIST-OTHER',
      list_id: 'LIST-OTHER',
    });

    const res = await sendPost({
      listId: 'LIST-1',
      scannedItem: { id: 'item-serial-1', item_name: '시리얼품목' },
      actionType: 'subtract',
      qty: 1,
      selectedSerialsToSubtract: ['SN-OTHER-WH'],
    });

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('SERIAL_WRONG_WAREHOUSE');
    expect(mockDbState.writes).toHaveLength(0);
  });
});
