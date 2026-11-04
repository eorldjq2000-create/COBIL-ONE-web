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
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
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
                    doc: vi.fn((subId?: string) => ({ id: subId || 'serial-doc' })),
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
            if (ref?.id && ref.id !== 'item-1') {
              const status = serialStatusMap.get(ref.id);
              return { exists: Boolean(status), data: () => (status ? { status } : null) };
            }
            return { exists: Boolean(mockDbState.itemData), data: () => mockDbState.itemData };
          }),
          update: vi.fn((ref: any, data: any) => { mockDbState.writes.push({ type: 'update', data }); }),
          set: vi.fn((ref: any, data: any) => { mockDbState.writes.push({ type: 'set', data }); }),
        };
        return await cb(tx);
      }),
    };

    mocks.getAdminDb.mockReturnValue(mockAdminDb);
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-1', userData: { company_code: 'COMP-A' } });
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  const sendPost = (payload: Record<string, unknown>) =>
    POST(new NextRequest('http://localhost:3000/api/warehouse/barcode', { method: 'POST', body: JSON.stringify(payload) }));

  describe('add actionType', () => {
    it('수량 3, 시리얼 2개 -> 400 (SERIAL_COUNT_MISMATCH) + 쓰기 0', async () => {
      const res = await sendPost({
        listId: 'LIST-1', scannedItem: { id: 'item-1', item_name: '바코드 품목' },
        actionType: 'add', qty: 3, serialsToAdd: ['S1', 'S2'],
      });
      expect(res.status).toBe(400);
      expect((await res.json()).code).toBe('SERIAL_COUNT_MISMATCH');
      expect(mockDbState.writes).toHaveLength(0);
    });

    it('시리얼 중복 -> 400 (SERIAL_DUPLICATE) + 쓰기 0', async () => {
      const res = await sendPost({
        listId: 'LIST-1', scannedItem: { id: 'item-1', item_name: '바코드 품목' },
        actionType: 'add', qty: 3, serialsToAdd: ['S1', 'S1', 'S2'],
      });
      expect(res.status).toBe(400);
      expect((await res.json()).code).toBe('SERIAL_DUPLICATE');
      expect(mockDbState.writes).toHaveLength(0);
    });

    it('수량 3, 시리얼 3개 -> 200 + 정상 쓰기', async () => {
      const res = await sendPost({
        listId: 'LIST-1', scannedItem: { id: 'item-1', item_name: '바코드 품목' },
        actionType: 'add', qty: 3, serialsToAdd: ['S1', 'S2', 'S3'],
      });
      expect(res.status).toBe(200);
      expect(mockDbState.writes.length).toBeGreaterThan(0);
    });

    it('시리얼 없음 -> 200 + 정상 쓰기 (기존과 동일)', async () => {
      const res = await sendPost({
        listId: 'LIST-1', scannedItem: { id: 'item-1', item_name: '바코드 품목' },
        actionType: 'add', qty: 3,
      });
      expect(res.status).toBe(200);
      expect(mockDbState.writes.length).toBeGreaterThan(0);
    });
  });

  describe('subtract actionType', () => {
    beforeEach(() => {
      serialStatusMap.set('S1', 'IN');
      serialStatusMap.set('S2', 'IN');
    });

    it('수량 2, 시리얼 1개 -> 400 (SERIAL_COUNT_MISMATCH) + 쓰기 0', async () => {
      const res = await sendPost({
        listId: 'LIST-1', scannedItem: { id: 'item-1', item_name: '바코드 품목' },
        actionType: 'subtract', qty: 2, selectedSerialsToSubtract: ['S1'],
      });
      expect(res.status).toBe(400);
      expect((await res.json()).code).toBe('SERIAL_COUNT_MISMATCH');
      expect(mockDbState.writes).toHaveLength(0);
    });

    it('시리얼 중복 -> 400 (SERIAL_DUPLICATE) + 쓰기 0', async () => {
      const res = await sendPost({
        listId: 'LIST-1', scannedItem: { id: 'item-1', item_name: '바코드 품목' },
        actionType: 'subtract', qty: 2, selectedSerialsToSubtract: ['S1', 'S1'],
      });
      expect(res.status).toBe(400);
      expect((await res.json()).code).toBe('SERIAL_DUPLICATE');
      expect(mockDbState.writes).toHaveLength(0);
    });

    it('수량 2, 시리얼 2개 -> 200 + 정상 쓰기', async () => {
      const res = await sendPost({
        listId: 'LIST-1', scannedItem: { id: 'item-1', item_name: '바코드 품목' },
        actionType: 'subtract', qty: 2, selectedSerialsToSubtract: ['S1', 'S2'],
      });
      expect(res.status).toBe(200);
      expect(mockDbState.writes.length).toBeGreaterThan(0);
    });

    it('시리얼 없음 -> 200 + 정상 쓰기 (기존과 동일)', async () => {
      const res = await sendPost({
        listId: 'LIST-1', scannedItem: { id: 'item-1', item_name: '바코드 품목' },
        actionType: 'subtract', qty: 2,
      });
      expect(res.status).toBe(200);
      expect(mockDbState.writes.length).toBeGreaterThan(0);
    });
  });
});
