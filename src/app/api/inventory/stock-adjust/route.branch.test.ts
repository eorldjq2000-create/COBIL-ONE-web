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

describe('POST /api/inventory/stock-adjust branch_uid guard', () => {
  let mockSet: any;
  let mockUpdate: any;
  let txDocRef: any;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SITE_URL = 'http://localhost:3000';

    mockSet = vi.fn();
    mockUpdate = vi.fn();
    txDocRef = { id: 'tx-doc-1' };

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
        if (name === 'Inventory_Transactions') {
          return { doc: vi.fn().mockReturnValue(txDocRef) };
        }
        return { doc: vi.fn().mockReturnValue({}) };
      }),
    };
    const companiesCollection = {
      doc: vi.fn().mockReturnValue(companyDoc),
    };

    const adminDb = {
      collection: vi.fn().mockReturnValue(companiesCollection),
      runTransaction: vi.fn(async (cb: any) => {
        const mockTransaction = {
          get: vi.fn().mockResolvedValue({
            empty: false,
            docs: [
              {
                id: 'item-doc-1',
                ref: { id: 'item-doc-1' },
                data: () => ({ sku_code: 'MAT-01', quantity: 20, safety_stock: 5, item_name: '자재A' }),
              },
            ],
          }),
          update: mockUpdate,
          set: mockSet,
        };
        return cb(mockTransaction);
      }),
    };

    mocks.getAdminDb.mockReturnValue(adminDb);
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  const createRequest = (body: Record<string, unknown>) =>
    new NextRequest('http://localhost:3000/api/inventory/stock-adjust', {
      method: 'POST',
      body: JSON.stringify(body),
    });

  it('(a) actor with branch_uid B1 sets branch_uid to B1', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'comp-a', user_name: '직원1', branch_uid: 'B1' },
    });

    const res = await POST(
      createRequest({ listId: 'list-1', materialCode: 'MAT-01', qty: 5, type: 'IN' })
    );

    expect(res.status).toBe(200);
    expect(mockSet).toHaveBeenCalledWith(
      txDocRef,
      expect.objectContaining({
        company_code: 'comp-a',
        item_id: 'item-doc-1',
        item_name: '자재A',
        list_id: 'list-1',
        type: 'IN',
        quantity: 5,
        previous_quantity: 20,
        new_quantity: 25,
        created_by: 'user-1',
        branch_uid: 'B1',
      })
    );
  });

  it('(b) actor without branch_uid sets branch_uid to HQ', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-2',
      userData: { company_code: 'comp-a', user_name: '직원2' },
    });

    const res = await POST(
      createRequest({ listId: 'list-1', materialCode: 'MAT-01', qty: 5, type: 'IN' })
    );

    expect(res.status).toBe(200);
    expect(mockSet).toHaveBeenCalledWith(
      txDocRef,
      expect.objectContaining({
        branch_uid: 'HQ',
      })
    );
  });

  it('(c) client payload branch_uid X is ignored and uses actor branch_uid', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-3',
      userData: { company_code: 'comp-a', user_name: '직원3', branch_uid: 'B2' },
    });

    const res = await POST(
      createRequest({ listId: 'list-1', materialCode: 'MAT-01', qty: 5, type: 'IN', branch_uid: 'X' })
    );

    expect(res.status).toBe(200);
    expect(mockSet).toHaveBeenCalledWith(
      txDocRef,
      expect.objectContaining({
        branch_uid: 'B2',
      })
    );
  });

  it('(f) rejection path writes 0 docs', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-4',
      userData: { company_code: 'comp-a', user_name: '직원4', branch_uid: 'B1' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const res = await POST(
      createRequest({ listId: 'list-1', materialCode: 'MAT-01', qty: 5, type: 'IN' })
    );

    expect(res.status).toBe(403);
    expect(mockSet).not.toHaveBeenCalled();
    expect(mockUpdate).not.toHaveBeenCalled();
  });
});
