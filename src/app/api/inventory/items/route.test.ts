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

describe('POST /api/inventory/items (Branch/Company Scope Isolation)', () => {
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

  it('rejects unauthenticated request when Authorization header is missing', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized: 유효한 인증 정보가 없습니다', status: 401 });

    const req = new NextRequest('http://localhost:3000/api/inventory/items', {
      method: 'POST',
      body: JSON.stringify({ company_code: 'COMPANY_A', listId: 'list1', folderId: 'folder1', item_name: '자재' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('rejects cross-company/cross-tenant request when user company does not match payload company_code', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user_123',
      userData: { company_code: 'COMPANY_B', user_name: '다른회사직원' },
      status: 200,
    });

    const req = new NextRequest('http://localhost:3000/api/inventory/items', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token' },
      body: JSON.stringify({
        company_code: 'COMPANY_A',
        listId: 'list1',
        folderId: 'folder1',
        item_name: '자재1',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('Forbidden: Company code mismatch');
  });

  it('rejects request when user does not have canManageWarehouse permission', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user_123',
      userData: { company_code: 'COMPANY_A', user_name: '직원' },
      status: 200,
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const req = new NextRequest('http://localhost:3000/api/inventory/items', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token' },
      body: JSON.stringify({
        company_code: 'COMPANY_A',
        listId: 'list1',
        folderId: 'folder1',
        item_name: '자재1',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mocks.checkWritePermission).toHaveBeenCalledWith('user_123', 'COMPANY_A', 'canManageWarehouse', mocks.adminDb);
  });
});
