import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  docSet: vi.fn(),
}));

let capturedSetData: any = null;

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: {
    collection: () => ({
      doc: () => ({
        collection: () => ({
          doc: () => ({
            id: 'order-req-1',
            set: async (data: any) => {
              capturedSetData = data;
              mocks.docSet(data);
            },
          }),
        }),
      }),
    }),
  },
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP'),
  },
}));

import { POST } from './route';

describe('POST /api/inventory/orders branch_uid recording (BR-D3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedSetData = null;
  });

  const basePayload = {
    company_code: 'COMP-A',
    item: { item_id: 'i1', item_name: '품목1' },
    qty: 10,
  };

  it('(a) 작성자 branch_uid B1 -> OrderRequests.branch_uid B1', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A', branch_uid: 'B1' },
    });

    const req = new NextRequest('http://localhost/api/inventory/orders', {
      method: 'POST',
      body: JSON.stringify(basePayload),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(capturedSetData?.branch_uid).toBe('B1');
  });

  it('(b) 작성자 지점 없음 -> HQ', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A' },
    });

    const req = new NextRequest('http://localhost/api/inventory/orders', {
      method: 'POST',
      body: JSON.stringify(basePayload),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(capturedSetData?.branch_uid).toBe('HQ');
  });

  it('(c) payload branch_uid X 무시하고 작성자 지점 B1 기록', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A', branch_uid: 'B1' },
    });

    const req = new NextRequest('http://localhost/api/inventory/orders', {
      method: 'POST',
      body: JSON.stringify({ ...basePayload, branch_uid: 'ATTACKER' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(capturedSetData?.branch_uid).toBe('B1');
  });

  it('(f) 필수 필드 누락 거절(400) -> 쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A' },
    });

    const req = new NextRequest('http://localhost/api/inventory/orders', {
      method: 'POST',
      body: JSON.stringify({ company_code: 'COMP-A' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(mocks.docSet).not.toHaveBeenCalled();
  });
});
