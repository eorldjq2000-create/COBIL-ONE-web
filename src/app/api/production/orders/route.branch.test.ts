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

describe('POST /api/production/orders branch isolation (BR-D6)', () => {
  let batchSetCalls: Array<{ ref: any; data: any }>;
  let mockBatch: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(true);
    batchSetCalls = [];
    mockBatch = {
      set: vi.fn((ref: any, data: any) => {
        batchSetCalls.push({ ref, data });
      }),
      commit: vi.fn().mockResolvedValue(undefined),
    };

    mocks.getAdminDb.mockReturnValue({
      batch: vi.fn(() => mockBatch),
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            doc: vi.fn(() => ({ id: 'new-order-id' })),
          })),
        })),
      })),
    });
  });

  const validPayload = {
    items: [
      { product_name: '완제품 X', quantity: 5, warehouse_id: 'WH-01' },
    ],
  };

  const createReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/production/orders', {
      method: 'POST',
      body: JSON.stringify(body),
    });

  it('(a) 작성자 branch_uid B1 → ProductionOrders.branch_uid B1', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-b1',
      userData: { company_code: 'COMP-A', branch_uid: 'B1', user_name: '테스터' },
    });

    const res = await POST(createReq(validPayload));
    expect(res.status).toBe(200);

    expect(batchSetCalls.length).toBe(1);
    expect(batchSetCalls[0].data.branch_uid).toBe('B1');
    const keys = Object.keys(batchSetCalls[0].data);
    expect(keys[keys.length - 1]).toBe('branch_uid');
  });

  it('(b) 작성자 지점 없음 → ProductionOrders.branch_uid HQ', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-nohq',
      userData: { company_code: 'COMP-A', user_name: '테스터' },
    });

    const res = await POST(createReq(validPayload));
    expect(res.status).toBe(200);

    expect(batchSetCalls.length).toBe(1);
    expect(batchSetCalls[0].data.branch_uid).toBe('HQ');
  });

  it('(c) payload에 branch_uid가 있어도 무시되고 작성자 지점 적용', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-b1',
      userData: { company_code: 'COMP-A', branch_uid: 'B1', user_name: '테스터' },
    });

    const res = await POST(
      createReq({
        items: [{ product_name: '완제품 X', quantity: 5, warehouse_id: 'WH-01', branch_uid: 'ATTACKER_BRANCH' }],
      })
    );
    expect(res.status).toBe(200);

    expect(batchSetCalls.length).toBe(1);
    expect(batchSetCalls[0].data.branch_uid).toBe('B1');
  });

  it('(f) 권한 없음 거절 → 쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-b1',
      userData: { company_code: 'COMP-A', branch_uid: 'B1' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const res = await POST(createReq(validPayload));
    expect(res.status).toBe(403);
    expect(batchSetCalls.length).toBe(0);
  });
});
