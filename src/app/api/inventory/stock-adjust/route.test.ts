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
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';

describe('POST /api/inventory/stock-adjust', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SITE_URL = 'http://localhost:3000';
  });

  it('rejects an unauthenticated request before transaction', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

    const response = await POST(
      new NextRequest('http://localhost:3000/api/inventory/stock-adjust', {
        method: 'POST',
        body: JSON.stringify({ listId: 'list-1', materialCode: 'MAT-01', qty: 5, type: 'OUT' }),
      }),
    );

    expect(response.status).toBe(401);
    expect(mocks.getAdminDb).not.toHaveBeenCalled();
  });

  it('rejects stock adjustment when user lacks canManageWarehouse permission', async () => {
    const adminDb = {};
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'company-a', role: 'staff', is_approved: true },
    });
    mocks.getAdminDb.mockReturnValue(adminDb);
    mocks.checkWritePermission.mockResolvedValue(false);

    const response = await POST(
      new NextRequest('http://localhost:3000/api/inventory/stock-adjust', {
        method: 'POST',
        body: JSON.stringify({ listId: 'list-1', materialCode: 'MAT-01', qty: 5, type: 'OUT' }),
      }),
    );

    expect(response.status).toBe(403);
    expect(mocks.checkWritePermission).toHaveBeenCalledWith('user-1', 'company-a', 'canManageWarehouse', adminDb);
  });

  it('rejects outgoing stock adjustment when request quantity exceeds available stock (negative stock prevention)', async () => {
    const itemsCollection = {
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
    };
    const listDoc = {
      collection: vi.fn().mockReturnValue(itemsCollection),
    };
    const listsCollection = {
      doc: vi.fn().mockReturnValue(listDoc),
    };
    const companyDoc = {
      collection: vi.fn((name: string) => {
        if (name === 'Lists') return listsCollection;
        return { doc: vi.fn().mockReturnValue({}) };
      }),
    };
    const companiesCollection = {
      doc: vi.fn().mockReturnValue(companyDoc),
    };

    const adminDb = {
      collection: vi.fn().mockReturnValue(companiesCollection),
      runTransaction: vi.fn(),
    };

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'company-a', role: 'manager', is_approved: true },
    });
    mocks.getAdminDb.mockReturnValue(adminDb);
    mocks.checkWritePermission.mockResolvedValue(true);

    adminDb.runTransaction.mockImplementation(async (callback: any) => {
      const mockTransaction = {
        get: vi.fn().mockResolvedValue({
          empty: false,
          docs: [
            {
              id: 'item-doc-1',
              ref: { id: 'item-doc-1' },
              data: () => ({ sku_code: 'MAT-01', quantity: 3, safety_stock: 5, item_name: '자재A' }),
            },
          ],
        }),
        update: vi.fn(),
        set: vi.fn(),
      };
      return callback(mockTransaction);
    });

    const response = await POST(
      new NextRequest('http://localhost:3000/api/inventory/stock-adjust', {
        method: 'POST',
        body: JSON.stringify({ listId: 'list-1', materialCode: 'MAT-01', qty: 10, type: 'OUT' }),
      }),
    );

    const json = await response.json();
    expect(response.status).toBe(400);
    expect(json.error).toContain('[음수 재고 방지 차단]');
  });
});
