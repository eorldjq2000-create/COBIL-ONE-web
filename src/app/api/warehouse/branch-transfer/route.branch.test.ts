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

describe('POST /api/warehouse/branch-transfer branch_uid guard', () => {
  let mockSet: any;
  let mockUpdate: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  const setupDbMock = (sourceData: Record<string, any>) => {
    mockSet = vi.fn();
    mockUpdate = vi.fn();

    const docMock: any = vi.fn(() => ({
      collection: vi.fn(() => ({
        doc: docMock,
        where: vi.fn(() => ({ limit: vi.fn(() => ({ isQuery: true })) })),
      })),
    }));

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({ doc: docMock })),
      runTransaction: vi.fn(async (cb) => cb({
        get: vi.fn(async (ref: any) => ref?.isQuery
          ? { empty: false, docs: [{ ref: { id: 'dest-1' }, data: () => ({ quantity: 10 }) }] }
          : { exists: true, data: () => sourceData }),
        update: mockUpdate,
        set: mockSet,
      })),
    });
  };

  const createRequest = (body: Record<string, any>) =>
    new NextRequest('http://localhost:3000/api/warehouse/branch-transfer', {
      method: 'POST',
      body: JSON.stringify(body),
    });

  const baseBody = {
    fromListId: 'WH-1',
    toListId: 'WH-2',
    itemId: 'ITEM-1',
    sku_code: 'SKU-1',
    item_name: '부품1',
    amount: 5,
  };

  it('(a) actor with branch_uid B1 sets branch_uid to B1 when sourceData has no branch_uid', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u1',
      userData: { company_code: 'COMP-A', user_name: '직원1', branch_uid: 'B1' },
    });
    // prevQty: 10, safety_stock: 10, amount: 5 -> newQty: 5 < safety_stock -> is_alarm: true -> Inventory_Transactions set
    setupDbMock({ quantity: 10, safety_stock: 10, item_name: '부품1' });

    const res = await POST(createRequest(baseBody));
    expect(res.status).toBe(200);

    const txCall = mockSet.mock.calls.find((c: any) => c[1]?.memo === 'BRANCH_TRANSFER_OUT');
    expect(txCall).toBeDefined();
    expect(txCall[1]).toEqual(
      expect.objectContaining({
        company_code: 'COMP-A',
        item_id: 'ITEM-1',
        item_name: '부품1',
        list_id: 'WH-1',
        type: 'OUT',
        quantity: 5,
        previous_quantity: 10,
        new_quantity: 5,
        memo: 'BRANCH_TRANSFER_OUT',
        created_by: 'u1',
        branch_uid: 'B1',
      })
    );
  });

  it('(b) actor without branch_uid sets branch_uid to HQ when sourceData has no branch_uid', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u2',
      userData: { company_code: 'COMP-A', user_name: '직원2' },
    });
    setupDbMock({ quantity: 10, safety_stock: 10, item_name: '부품1' });

    const res = await POST(createRequest(baseBody));
    expect(res.status).toBe(200);

    const txCall = mockSet.mock.calls.find((c: any) => c[1]?.memo === 'BRANCH_TRANSFER_OUT');
    expect(txCall).toBeDefined();
    expect(txCall[1].branch_uid).toBe('HQ');
  });

  it('(c) client payload branch_uid X is ignored and uses actor branch_uid', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u3',
      userData: { company_code: 'COMP-A', user_name: '직원3', branch_uid: 'B3' },
    });
    setupDbMock({ quantity: 10, safety_stock: 10, item_name: '부품1' });

    const res = await POST(createRequest({ ...baseBody, branch_uid: 'X' }));
    expect(res.status).toBe(200);

    const txCall = mockSet.mock.calls.find((c: any) => c[1]?.memo === 'BRANCH_TRANSFER_OUT');
    expect(txCall).toBeDefined();
    expect(txCall[1].branch_uid).toBe('B3');
  });

  it('(d) sourceData with branch_uid B_SRC inherits source branch_uid on tx log', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u4',
      userData: { company_code: 'COMP-A', user_name: '직원4', branch_uid: 'HQ' },
    });
    setupDbMock({ quantity: 10, safety_stock: 10, item_name: '부품1', branch_uid: 'B_SRC' });

    const res = await POST(createRequest(baseBody));
    expect(res.status).toBe(200);

    const txCall = mockSet.mock.calls.find((c: any) => c[1]?.memo === 'BRANCH_TRANSFER_OUT');
    expect(txCall).toBeDefined();
    expect(txCall[1].branch_uid).toBe('B_SRC');
  });

  it('(f) rejection path on insufficient stock writes 0 docs', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u5',
      userData: { company_code: 'COMP-A', user_name: '직원5', branch_uid: 'B1' },
    });
    setupDbMock({ quantity: 2, safety_stock: 10, item_name: '부품1' }); // 2 < 5

    const res = await POST(createRequest(baseBody));
    expect(res.status).toBe(400);
    expect(mockSet).not.toHaveBeenCalled();
    expect(mockUpdate).not.toHaveBeenCalled();
  });
});
