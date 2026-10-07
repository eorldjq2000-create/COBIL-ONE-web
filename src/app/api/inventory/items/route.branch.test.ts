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

describe('POST /api/inventory/items branch_uid guard', () => {
  let txDocRef: any;
  let itemDocRef: any;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.FIREBASE_PROJECT_ID = 'test-project';

    itemDocRef = { id: 'new-item-doc' };
    txDocRef = { id: 'new-tx-doc' };

    mocks.adminDb.collection.mockImplementation((colName: string) => {
      if (colName === 'Companies') {
        return {
          doc: vi.fn((_companyCode: string) => ({
            collection: vi.fn((subCol: string) => {
              if (subCol === 'Lists') {
                return {
                  doc: vi.fn(() => ({
                    collection: vi.fn(() => ({
                      doc: vi.fn(() => itemDocRef),
                    })),
                  })),
                };
              }
              if (subCol === 'Inventory_Transactions') {
                return {
                  doc: vi.fn(() => txDocRef),
                };
              }
              return { doc: vi.fn(() => ({})) };
            }),
          })),
        };
      }
      return { doc: vi.fn(() => ({})) };
    });

    mocks.adminDb.batch.mockReturnValue({
      set: mocks.mockBatchSet,
      commit: mocks.mockBatchCommit,
    });
  });

  const createRequest = (body: Record<string, unknown>) =>
    new NextRequest('http://localhost:3000/api/inventory/items', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token' },
      body: JSON.stringify(body),
    });

  it('(a) actor with branch_uid B1 sets branch_uid to B1 on Inventory_Transactions', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user_1',
      userData: { company_code: 'COMPANY_A', user_name: '직원1', branch_uid: 'B1' },
      status: 200,
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const req = createRequest({
      company_code: 'COMPANY_A',
      listId: 'list1',
      folderId: 'folder1',
      item_name: '자재1',
      quantity: 5,
    });

    const res = await POST(req);
    expect(res.status).toBe(200);

    const txCall = mocks.mockBatchSet.mock.calls.find(
      (c) => c[0] === txDocRef
    );
    expect(txCall).toBeDefined();
    expect(txCall![1]).toEqual(
      expect.objectContaining({
        company_code: 'COMPANY_A',
        item_id: 'new-item-doc',
        item_name: '자재1',
        type: 'IN',
        quantity: 5,
        reason_code: 'RECEIPT',
        branch_uid: 'B1',
      })
    );
  });

  it('(b) actor without branch_uid sets branch_uid to HQ', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user_2',
      userData: { company_code: 'COMPANY_A', user_name: '직원2' },
      status: 200,
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const req = createRequest({
      company_code: 'COMPANY_A',
      listId: 'list1',
      folderId: 'folder1',
      item_name: '자재1',
      quantity: 5,
    });

    const res = await POST(req);
    expect(res.status).toBe(200);

    const txCall = mocks.mockBatchSet.mock.calls.find(
      (c) => c[0] === txDocRef
    );
    expect(txCall).toBeDefined();
    expect(txCall![1].branch_uid).toBe('HQ');
  });

  it('(c) client payload branch_uid X is ignored and uses actor branch_uid', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user_3',
      userData: { company_code: 'COMPANY_A', user_name: '직원3', branch_uid: 'B2' },
      status: 200,
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const req = createRequest({
      company_code: 'COMPANY_A',
      listId: 'list1',
      folderId: 'folder1',
      item_name: '자재1',
      quantity: 5,
      branch_uid: 'X',
    });

    const res = await POST(req);
    expect(res.status).toBe(200);

    const txCall = mocks.mockBatchSet.mock.calls.find(
      (c) => c[0] === txDocRef
    );
    expect(txCall).toBeDefined();
    expect(txCall![1].branch_uid).toBe('B2');
  });

  it('(f) rejection path writes 0 docs', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user_4',
      userData: { company_code: 'COMPANY_A', user_name: '직원4', branch_uid: 'B1' },
      status: 200,
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const req = createRequest({
      company_code: 'COMPANY_A',
      listId: 'list1',
      folderId: 'folder1',
      item_name: '자재1',
      quantity: 5,
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mocks.mockBatchSet).not.toHaveBeenCalled();
    expect(mocks.mockBatchCommit).not.toHaveBeenCalled();
  });
});
