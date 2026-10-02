import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  mockBatchSet: vi.fn(),
  mockBatchCommit: vi.fn(),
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

describe('POST /api/inventory/items (Item Create & Validation)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.FIREBASE_PROJECT_ID = 'test-project';

    mocks.adminDb.collection.mockImplementation(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({
            collection: vi.fn(() => ({
              doc: vi.fn(() => ({ id: 'new-item-doc' })),
            })),
          })),
        })),
      })),
    }));

    mocks.adminDb.batch.mockReturnValue({
      set: mocks.mockBatchSet,
      commit: mocks.mockBatchCommit,
    });
  });

  it('rejects request with 400 and writes 0 when non-editable field is passed', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user_123',
      userData: { company_code: 'COMPANY_A', user_name: '직원' },
      status: 200,
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const req = new NextRequest('http://localhost:3000/api/inventory/items', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token' },
      body: JSON.stringify({
        company_code: 'COMPANY_A',
        listId: 'list1',
        folderId: 'folder1',
        item_name: '자재1',
        price_history: [{ price: 500 }],
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe('FIELD_NOT_EDITABLE');
    expect(mocks.mockBatchCommit).not.toHaveBeenCalled();
  });

  it('rejects request with 400 and writes 0 when quantity is negative', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user_123',
      userData: { company_code: 'COMPANY_A', user_name: '직원' },
      status: 200,
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const req = new NextRequest('http://localhost:3000/api/inventory/items', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token' },
      body: JSON.stringify({
        company_code: 'COMPANY_A',
        listId: 'list1',
        folderId: 'folder1',
        item_name: '자재1',
        quantity: -10,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe('INVALID_NUMBER');
    expect(mocks.mockBatchCommit).not.toHaveBeenCalled();
  });

  it('creates item and adds receipt transaction with reason_code RECEIPT when quantity > 0', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user_123',
      userData: { company_code: 'COMPANY_A', user_name: '직원', branch: '강남' },
      status: 200,
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const req = new NextRequest('http://localhost:3000/api/inventory/items', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token' },
      body: JSON.stringify({
        company_code: 'COMPANY_A',
        listId: 'list1',
        folderId: 'folder1',
        item_name: '자재1',
        quantity: 10,
        safety_stock: 5,
        status: '품절', // 클라이언트 status 무시 검증
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.mockBatchSet).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        company_code: 'COMPANY_A',
        folder_id: 'folder1',
        status: '정상', // 서버가 계산
        quantity: 10,
      })
    );
    expect(mocks.mockBatchSet).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        type: 'IN',
        quantity: 10,
        reason_code: 'RECEIPT',
      })
    );
    expect(mocks.mockBatchCommit).toHaveBeenCalled();
  });
});
