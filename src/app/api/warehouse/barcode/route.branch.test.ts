import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));
vi.mock('@/utils/permissions', () => ({
  checkWritePermission: mocks.checkWritePermission,
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'server-timestamp'),
  },
}));

import { POST } from './route';

describe('POST /api/warehouse/barcode branch_uid guard', () => {
  let mockDbState: {
    itemData: any;
    writes: { type: string; data: any }[];
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockDbState = {
      itemData: {
        quantity: 10,
        safety_stock: 5,
        item_name: '바코드 품목',
      },
      writes: [],
    };

    const mockAdminDb = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            doc: vi.fn(() => ({
              collection: vi.fn(() => ({
                doc: vi.fn(() => ({
                  id: 'item-1',
                  collection: vi.fn(() => ({
                    limit: vi.fn(() => ({ empty: true, size: 0, docs: [] })),
                    doc: vi.fn((id?: string) => ({ id: id || 'sub-doc' })),
                  })),
                })),
              })),
            })),
          })),
        })),
      })),
      runTransaction: vi.fn(async (cb: any) => {
        const tx = {
          get: vi.fn().mockImplementation(async (ref: any) => {
            if (ref?.empty !== undefined || ref?._isQuery) {
              return { empty: true, size: 0, docs: [] };
            }
            return {
              exists: Boolean(mockDbState.itemData),
              data: () => mockDbState.itemData,
            };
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
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  const basePayload = {
    listId: 'LIST-1',
    scannedItem: { id: 'item-1', item_name: '바코드 품목' },
    actionType: 'add',
    qty: 5,
  };

  it('(a) actor with branch_uid B1 sets branch_uid to B1 on Inventory_Transactions', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A', user_name: '직원1', branch_uid: 'B1' },
    });

    const req = new NextRequest('http://localhost:3000/api/warehouse/barcode', {
      method: 'POST',
      body: JSON.stringify(basePayload),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);

    const txWrite = mockDbState.writes.find((w) => w.type === 'set' && w.data.type === 'IN');
    expect(txWrite).toBeDefined();
    expect(txWrite!.data).toEqual(
      expect.objectContaining({
        company_code: 'COMP-A',
        item_id: 'item-1',
        item_name: '바코드 품목',
        list_id: 'LIST-1',
        type: 'IN',
        quantity: 5,
        previous_quantity: 10,
        new_quantity: 15,
        created_by: 'user-1',
        branch_uid: 'B1',
      })
    );
  });

  it('(b) actor without branch_uid sets branch_uid to HQ', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-2',
      userData: { company_code: 'COMP-A', user_name: '직원2' },
    });

    const req = new NextRequest('http://localhost:3000/api/warehouse/barcode', {
      method: 'POST',
      body: JSON.stringify(basePayload),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);

    const txWrite = mockDbState.writes.find((w) => w.type === 'set' && w.data.type === 'IN');
    expect(txWrite).toBeDefined();
    expect(txWrite!.data.branch_uid).toBe('HQ');
  });

  it('(c) client payload branch_uid X is ignored and uses actor branch_uid', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-3',
      userData: { company_code: 'COMP-A', user_name: '직원3', branch_uid: 'B2' },
    });

    const req = new NextRequest('http://localhost:3000/api/warehouse/barcode', {
      method: 'POST',
      body: JSON.stringify({ ...basePayload, branch_uid: 'X' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);

    const txWrite = mockDbState.writes.find((w) => w.type === 'set' && w.data.type === 'IN');
    expect(txWrite).toBeDefined();
    expect(txWrite!.data.branch_uid).toBe('B2');
  });

  it('(f) rejection path writes 0 docs', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-4',
      userData: { company_code: 'COMP-A', user_name: '직원4', branch_uid: 'B1' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const req = new NextRequest('http://localhost:3000/api/warehouse/barcode', {
      method: 'POST',
      body: JSON.stringify(basePayload),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mockDbState.writes.length).toBe(0);
  });
});
