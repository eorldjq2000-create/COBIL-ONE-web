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

describe('POST /api/warehouse/barcode — Serial State Validation', () => {
  let mockDbState: { itemData: any; writes: { type: string; data?: any }[] };
  const serialStore = new Map<string, { serial_number: string; status: string }>();

  beforeEach(() => {
    vi.clearAllMocks();
    serialStore.clear();
    mockDbState = {
      itemData: { id: 'item-1', item_name: '바코드 품목', quantity: 10, safety_stock: 5, serial_tracking: true },
      writes: [],
    };

    const mockAdminDb = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            doc: vi.fn(() => ({
              collection: vi.fn(() => ({
                doc: vi.fn((docId?: string) => ({
                  id: docId || 'mock-doc-id',
                  collection: vi.fn(() => ({
                    doc: vi.fn((subId?: string) => ({ id: subId || 'serial-doc' })),
                    limit: vi.fn(() => ({ empty: false, size: 1, docs: [{ id: 'mock-serial' }] })),
                  })),
                })),
              })),
            })),
          })),
        })),
      })),
      runTransaction: vi.fn(async (cb: any) => {
        const tx = {
          get: vi.fn(async (ref: any) => {
            if (ref?.empty !== undefined || ref?._isQuery) {
              return { empty: false, size: 1, docs: [{ id: 'mock-serial' }] };
            }
            if (ref?.id && ref.id !== 'item-1') {
              const serialDoc = serialStore.get(ref.id);
              return {
                exists: Boolean(serialDoc),
                data: () => serialDoc || null,
              };
            }
            return { exists: Boolean(mockDbState.itemData), data: () => mockDbState.itemData };
          }),
          update: vi.fn((ref: any, data: any) => {
            mockDbState.writes.push({ type: 'update', data });
            if (ref?.id && serialStore.has(ref.id)) {
              serialStore.set(ref.id, { ...serialStore.get(ref.id)!, ...data });
            }
          }),
          set: vi.fn((ref: any, data: any) => {
            mockDbState.writes.push({ type: 'set', data });
            if (ref?.id && ref.id !== 'item-1') {
              serialStore.set(ref.id, data);
            }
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

  it('기존 IN 상태 시리얼 재입고 시 409 SERIAL_ALREADY_IN + 쓰기 0', async () => {
    serialStore.set('SN-EXISTING', { serial_number: 'SN-EXISTING', status: 'IN' });

    const res = await sendPost({
      listId: 'LIST-1', scannedItem: { id: 'item-1', item_name: '바코드 품목' },
      actionType: 'add', qty: 1, serialsToAdd: ['SN-EXISTING'],
    });

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('SERIAL_ALREADY_IN');
    expect(mockDbState.writes).toHaveLength(0);
  });

  it('기존 OUT 상태 시리얼은 재입고 허용 (200 + IN 상태로 갱신)', async () => {
    serialStore.set('SN-RETURNED', { serial_number: 'SN-RETURNED', status: 'OUT' });

    const res = await sendPost({
      listId: 'LIST-1', scannedItem: { id: 'item-1', item_name: '바코드 품목' },
      actionType: 'add', qty: 1, serialsToAdd: ['SN-RETURNED'],
    });

    expect(res.status).toBe(200);
    expect(mockDbState.writes.length).toBeGreaterThan(0);
    const setWrite = mockDbState.writes.find((w) => w.type === 'set' && w.data.serial_number === 'SN-RETURNED');
    expect(setWrite?.data.status).toBe('IN');
  });

  it('대장에 없는 시리얼 출고 시 409 SERIAL_NOT_IN_STOCK (500 아님) + 쓰기 0', async () => {
    const res = await sendPost({
      listId: 'LIST-1', scannedItem: { id: 'item-1', item_name: '바코드 품목' },
      actionType: 'subtract', qty: 1, selectedSerialsToSubtract: ['SN-NOT-FOUND'],
    });

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('SERIAL_NOT_IN_STOCK');
    expect(mockDbState.writes).toHaveLength(0);
  });

  it('대장에 있으나 OUT 상태인 시리얼 출고 시 409 SERIAL_NOT_IN_STOCK + 쓰기 0', async () => {
    serialStore.set('SN-ALREADY-OUT', { serial_number: 'SN-ALREADY-OUT', status: 'OUT' });

    const res = await sendPost({
      listId: 'LIST-1', scannedItem: { id: 'item-1', item_name: '바코드 품목' },
      actionType: 'subtract', qty: 1, selectedSerialsToSubtract: ['SN-ALREADY-OUT'],
    });

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('SERIAL_NOT_IN_STOCK');
    expect(mockDbState.writes).toHaveLength(0);
  });

  it('IN 상태 시리얼 출고 시 200 + OUT 상태로 갱신', async () => {
    serialStore.set('SN-IN-STOCK', { serial_number: 'SN-IN-STOCK', status: 'IN' });

    const res = await sendPost({
      listId: 'LIST-1', scannedItem: { id: 'item-1', item_name: '바코드 품목' },
      actionType: 'subtract', qty: 1, selectedSerialsToSubtract: ['SN-IN-STOCK'],
    });

    expect(res.status).toBe(200);
    const updateWrite = mockDbState.writes.find((w) => w.type === 'update' && w.data.status === 'OUT');
    expect(updateWrite).toBeDefined();
  });

  it('신규 시리얼 3개 정상 입고 -> 200 + 3개 모두 IN 등록 및 arrayUnion/Timestamp 이력', async () => {
    const res = await sendPost({
      listId: 'LIST-1', scannedItem: { id: 'item-1', item_name: '바코드 품목' },
      actionType: 'add', qty: 3, serialsToAdd: ['S-01', 'S-02', 'S-03'],
    });

    expect(res.status).toBe(200);
    const serialSets = mockDbState.writes.filter((w) => w.type === 'set' && w.data.serial_number);
    expect(serialSets).toHaveLength(3);
    serialSets.forEach((w) => expect(w.data.status).toBe('IN'));

    const ledgerSets = mockDbState.writes.filter((w) => w.type === 'set' && w.data.history);
    expect(ledgerSets).toHaveLength(3);
    ledgerSets.forEach((w) => {
      expect(w.data.history._methodName).toBe('arrayUnion');
      expect(w.data.history.elements[0].at instanceof mocks.MockTimestamp).toBe(true);
    });
  });
});
