import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyFirebaseIdToken: vi.fn(),
  checkWritePermission: vi.fn(),
  mockDocGet: vi.fn(),
  mockBatchSet: vi.fn(),
  mockBatchCommit: vi.fn(),
  adminDb: {
    collection: vi.fn(),
    batch: vi.fn(),
  },
}));

vi.mock('@/lib/firebaseAdmin', () => ({ adminDb: mocks.adminDb }));
vi.mock('@/lib/verify-firebase-token', () => ({ verifyFirebaseIdToken: mocks.verifyFirebaseIdToken }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';

describe('POST /api/inventory/items (Branch/Company Scope Isolation)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.FIREBASE_PROJECT_ID = 'test-project';

    mocks.adminDb.collection.mockImplementation((collName: string) => {
      if (collName === 'Users') {
        return {
          doc: vi.fn(() => ({
            get: mocks.mockDocGet,
          })),
        };
      }
      return {
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            doc: vi.fn(() => ({
              collection: vi.fn(() => ({
                doc: vi.fn(() => ({ id: 'new-item-doc' })),
              })),
            })),
          })),
        })),
      };
    });

    mocks.adminDb.batch.mockReturnValue({
      set: mocks.mockBatchSet,
      commit: mocks.mockBatchCommit,
    });
  });

  it('rejects unauthenticated request when Authorization header is missing', async () => {
    const req = new NextRequest('http://localhost:3000/api/inventory/items', {
      method: 'POST',
      body: JSON.stringify({ company_code: 'COMPANY_A', listId: 'list1', folderId: 'folder1', item_name: '자재' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('rejects cross-company/cross-tenant request when user company does not match payload company_code', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'user_123' });
    mocks.mockDocGet.mockResolvedValue({
      data: () => ({ company_code: 'COMPANY_B', user_name: '다른회사직원' }),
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
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'user_123' });
    mocks.mockDocGet.mockResolvedValue({
      data: () => ({ company_code: 'COMPANY_A', user_name: '직원' }),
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
