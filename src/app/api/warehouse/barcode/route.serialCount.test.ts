import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'server-timestamp'),
    arrayUnion: vi.fn((elem: any) => ({ _methodName: 'arrayUnion', elements: [elem] })),
  },
  Timestamp: {
    now: vi.fn(() => ({ seconds: 123456, nanoseconds: 0 })),
  },
}));

import { POST } from './route';

describe('POST /api/warehouse/barcode — Serial Count and Duplication Validation', () => {
  let mockDbState: { itemData: any; writes: { type: string; data?: any }[] };
  const serialStatusMap = new Map<string, string>();

  beforeEach(() => {
    vi.clearAllMocks();
    serialStatusMap.clear();
    mockDbState = {
      itemData: { id: 'item-1', item_name: '바코드 품목', quantity: 10, safety_stock: 5 },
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
                    doc: vi.fn((subId?: string) => ({ id: subId || 'mock-serial-doc' })),
                    limit: vi.fn(() => ({ empty: true, size: 0, docs: [] })),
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
              return { empty: true, size: 0, docs: [] };
            }
            if (ref?.id && ref.id !== 'item-1') {
              const status = serialStatusMap.get(ref.id);
              return {
                exists: Boolean(status),
                data: () => (status ? { serial_number: ref.id, status } : null),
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

  it('입고(add): serialsToAdd 미전달 시 400 없이 통과 (일반 품목 하위 호환)', async () => {
    const res = await sendPost({
      listId: 'LIST-1', scannedItem: { id: 'item-1', item_name: '일반 품목' },
      actionType: 'add', qty: 2,
    });
    expect(res.status).toBe(200);
  });

  it('입고(add): serialsToAdd 개수가 qty와 다르면 400 + SERIAL_COUNT_MISMATCH', async () => {
    const res = await sendPost({
      listId: 'LIST-1', scannedItem: { id: 'item-1', item_name: '바코드 품목' },
      actionType: 'add', qty: 3, serialsToAdd: ['SN-01', 'SN-02'],
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe('SERIAL_COUNT_MISMATCH');
    expect(mockDbState.writes).toHaveLength(0);
  });

  it('입고(add): serialsToAdd 에 중복이 있으면 400 + SERIAL_DUPLICATE', async () => {
    const res = await sendPost({
      listId: 'LIST-1', scannedItem: { id: 'item-1', item_name: '바코드 품목' },
      actionType: 'add', qty: 2, serialsToAdd: ['SN-01', 'SN-01'],
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe('SERIAL_DUPLICATE');
    expect(mockDbState.writes).toHaveLength(0);
  });

  it('출고(subtract): selectedSerialsToSubtract 개수가 qty와 다르면 400 + SERIAL_COUNT_MISMATCH', async () => {
    const res = await sendPost({
      listId: 'LIST-1', scannedItem: { id: 'item-1', item_name: '바코드 품목' },
      actionType: 'subtract', qty: 2, selectedSerialsToSubtract: ['SN-01'],
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe('SERIAL_COUNT_MISMATCH');
    expect(mockDbState.writes).toHaveLength(0);
  });

  it('출고(subtract): selectedSerialsToSubtract 에 중복이 있으면 400 + SERIAL_DUPLICATE', async () => {
    const res = await sendPost({
      listId: 'LIST-1', scannedItem: { id: 'item-1', item_name: '바코드 품목' },
      actionType: 'subtract', qty: 2, selectedSerialsToSubtract: ['SN-01', 'SN-01'],
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe('SERIAL_DUPLICATE');
    expect(mockDbState.writes).toHaveLength(0);
  });

  it('정상 입고: serialsToAdd 개수가 qty와 정확히 일치하면 200 성공', async () => {
    const res = await sendPost({
      listId: 'LIST-1', scannedItem: { id: 'item-1', item_name: '바코드 품목' },
      actionType: 'add', qty: 2, serialsToAdd: ['SN-01', 'SN-02'],
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
  });
});
