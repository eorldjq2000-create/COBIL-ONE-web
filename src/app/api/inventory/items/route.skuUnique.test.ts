import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  mockBatchSet: vi.fn(),
  mockBatchCommit: vi.fn(),
  whereGetMock: vi.fn(),
  adminDb: {
    collection: vi.fn(),
    batch: vi.fn(),
  },
}));

vi.mock('@/lib/firebaseAdmin', () => ({ adminDb: mocks.adminDb }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';

describe('POST /api/inventory/items — Warehouse SKU Uniqueness Validation', () => {
  let existingItems: Array<{ id: string; data: Record<string, any> }> = [];

  beforeEach(() => {
    vi.clearAllMocks();
    existingItems = [];

    mocks.adminDb.collection.mockImplementation((_col: string) => ({
      doc: (_docId: string) => ({
        collection: (_subCol: string) => ({
          doc: (_subDocId: string) => ({
            collection: (_itemCol: string) => ({
              doc: () => ({ id: 'new-item-doc-id' }),
              where: (field: string, _op: string, val: string) => ({
                limit: (lim: number) => ({
                  get: mocks.whereGetMock.mockImplementation(async () => {
                    const matched = existingItems.filter(
                      (item) => item.data[field] === val
                    );
                    return {
                      docs: matched.slice(0, lim).map((item) => ({
                        id: item.id,
                        data: () => item.data,
                      })),
                    };
                  }),
                }),
              }),
            }),
          }),
        }),
      }),
    }));

    mocks.adminDb.batch.mockReturnValue({
      set: mocks.mockBatchSet,
      commit: mocks.mockBatchCommit,
    });

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_123',
      userData: { company_code: 'COMPANY_A', user_name: '테스터' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  const sendPost = (body: Record<string, unknown>) =>
    POST(
      new NextRequest('http://localhost:3000/api/inventory/items', {
        method: 'POST',
        headers: { Authorization: 'Bearer valid-token' },
        body: JSON.stringify(body),
      })
    );

  it('같은 창고 같은 SKU(활성) -> 409 (SKU_DUPLICATE) + 쓰기 0', async () => {
    existingItems.push({
      id: 'existing-1',
      data: { sku_code: 'SKU-DUPE', is_deleted: false },
    });

    const res = await sendPost({
      company_code: 'COMPANY_A',
      listId: 'WH-1',
      folderId: 'folder1',
      item_name: '신규자재',
      sku_code: ' SKU-DUPE ',
      quantity: 5,
    });

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('SKU_DUPLICATE');
    expect(mocks.mockBatchCommit).not.toHaveBeenCalled();
  });

  it('삭제된 품목만 -> 허용 (200 + 쓰기)', async () => {
    existingItems.push({
      id: 'deleted-1',
      data: { sku_code: 'SKU-OLD', is_deleted: true },
    });

    const res = await sendPost({
      company_code: 'COMPANY_A',
      listId: 'WH-1',
      folderId: 'folder1',
      item_name: '신규자재',
      sku_code: 'SKU-OLD',
      quantity: 5,
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(mocks.mockBatchCommit).toHaveBeenCalled();
  });

  it('다른 창고 -> 허용 (200 + 쓰기)', async () => {
    const res = await sendPost({
      company_code: 'COMPANY_A',
      listId: 'WH-2',
      folderId: 'folder1',
      item_name: '신규자재',
      sku_code: 'SKU-OTHER',
      quantity: 5,
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(mocks.mockBatchCommit).toHaveBeenCalled();
  });

  it('빈 SKU -> 조회 0회 + 허용 (200 + 쓰기)', async () => {
    const res = await sendPost({
      company_code: 'COMPANY_A',
      listId: 'WH-1',
      folderId: 'folder1',
      item_name: '신규자재',
      sku_code: '   ',
      quantity: 5,
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(mocks.whereGetMock).not.toHaveBeenCalled();
    expect(mocks.mockBatchCommit).toHaveBeenCalled();
  });
});
