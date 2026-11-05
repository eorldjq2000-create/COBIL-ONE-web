import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  checkInboundCapacity: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));
vi.mock('@/lib/inventory/capacityGuard', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/inventory/capacityGuard')>();
  return {
    ...actual,
    checkInboundCapacity: mocks.checkInboundCapacity,
  };
});

import { POST } from './route';

describe('POST /api/warehouse/barcode — Capacity Guard Tests', () => {
  let mockDbState: { itemData: any; writes: { type: string; data?: any }[] };
  let runTransactionMock: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockDbState = {
      itemData: { id: 'item-1', item_name: '바코드 품목', quantity: 10, safety_stock: 5 },
      writes: [],
    };

    runTransactionMock = vi.fn(async (cb: any) => {
      const tx = {
        get: vi.fn(async (ref: any) => {
          if (ref?.empty !== undefined || ref?._isQuery) {
            return { empty: true, size: 0, docs: [] };
          }
          return { exists: Boolean(mockDbState.itemData), data: () => mockDbState.itemData };
        }),
        update: vi.fn((ref: any, data: any) => { mockDbState.writes.push({ type: 'update', data }); }),
        set: vi.fn((ref: any, data: any) => { mockDbState.writes.push({ type: 'set', data }); }),
      };
      return await cb(tx);
    });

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
                    limit: vi.fn(() => ({ empty: true, size: 0, docs: [] })),
                  })),
                })),
              })),
            })),
          })),
        })),
      })),
      runTransaction: runTransactionMock,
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

  it('정책 미설정 / 용량 0 / units_per_pallet 없음 (가드 null 반환) -> 200 + 정상 쓰기', async () => {
    mocks.checkInboundCapacity.mockResolvedValue(null);
    const res = await sendPost({
      listId: 'LIST-1', scannedItem: { id: 'item-1', item_name: '바코드 품목' },
      actionType: 'add', qty: 5,
    });
    expect(res.status).toBe(200);
    expect(mockDbState.writes.length).toBeGreaterThan(0);
    expect(mocks.checkInboundCapacity).toHaveBeenCalledTimes(1);
    expect(mocks.checkInboundCapacity).toHaveBeenCalledWith(
      expect.anything(),
      'COMP-A',
      'LIST-1',
      [{ itemId: 'item-1', qty: 5 }]
    );
  });

  it('WARN 정책 초과 -> 200 통과 및 응답 계약 불변(경고 필드 없음)', async () => {
    mocks.checkInboundCapacity.mockResolvedValue({
      over: true,
      policy: 'WARN',
      capacity: 100,
      used: 95,
      incomingPallets: 10,
    });
    const res = await sendPost({
      listId: 'LIST-1', scannedItem: { id: 'item-1', item_name: '바코드 품목' },
      actionType: 'add', qty: 5,
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.warning).toBeUndefined();
    expect(mockDbState.writes.length).toBeGreaterThan(0);
  });

  it('BLOCK 정책 초과 -> 409 CAPACITY_EXCEEDED + 쓰기 0(재고·로그)', async () => {
    mocks.checkInboundCapacity.mockResolvedValue({
      over: true,
      policy: 'BLOCK',
      capacity: 100,
      used: 95,
      incomingPallets: 10,
    });
    const res = await sendPost({
      listId: 'LIST-1', scannedItem: { id: 'item-1', item_name: '바코드 품목' },
      actionType: 'add', qty: 5,
    });
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('CAPACITY_EXCEEDED');
    expect(body.capacity).toBe(100);
    expect(body.used).toBe(95);
    expect(body.incomingPallets).toBe(10);
    expect(runTransactionMock).not.toHaveBeenCalled();
    expect(mockDbState.writes).toHaveLength(0);
  });

  it('시리얼 입고 + BLOCK 정책 초과 -> 409 및 시리얼/재고 쓰기 0', async () => {
    mocks.checkInboundCapacity.mockResolvedValue({
      over: true,
      policy: 'BLOCK',
      capacity: 50,
      used: 48,
      incomingPallets: 5,
    });
    const res = await sendPost({
      listId: 'LIST-1', scannedItem: { id: 'item-1', item_name: '바코드 품목' },
      actionType: 'add', qty: 2, serialsToAdd: ['S1', 'S2'],
    });
    expect(res.status).toBe(409);
    expect(runTransactionMock).not.toHaveBeenCalled();
    expect(mockDbState.writes).toHaveLength(0);
  });

  it('subtract actionType -> checkInboundCapacity 미호출(0회) 및 정상 200', async () => {
    const res = await sendPost({
      listId: 'LIST-1', scannedItem: { id: 'item-1', item_name: '바코드 품목' },
      actionType: 'subtract', qty: 3,
    });
    expect(res.status).toBe(200);
    expect(mocks.checkInboundCapacity).not.toHaveBeenCalled();
    expect(runTransactionMock).toHaveBeenCalledTimes(1);
    expect(mockDbState.writes.length).toBeGreaterThan(0);
  });
});
