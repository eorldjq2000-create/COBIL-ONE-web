import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const mockTxSet = vi.fn();
  const mockRunTransaction = vi.fn();
  const mockDbCollection = vi.fn();

  const mockDb = {
    collection: mockDbCollection,
    runTransaction: mockRunTransaction,
  };

  return {
    verifyUser: vi.fn(),
    getAdminDb: vi.fn(() => mockDb),
    mockDb,
    mockTxSet,
    mockRunTransaction,
  };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { POST } from './route';

describe('POST /api/production/mrp-calculate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unauthenticated requests with existing rejection (401)', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

    const req = new NextRequest('http://localhost:3000/api/production/mrp-calculate', {
      method: 'POST',
      body: JSON.stringify({ company_code: 'COMP-A', orderId: 'SO-001' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe('Unauthorized');
    expect(mocks.mockRunTransaction).not.toHaveBeenCalled();
    expect(mocks.mockTxSet).not.toHaveBeenCalled();
  });

  it('returns 410 and USE_MRP_EXPLODE for authenticated requests with zero DB calls', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP-A' },
    });

    const req = new NextRequest('http://localhost:3000/api/production/mrp-calculate', {
      method: 'POST',
      body: JSON.stringify({ company_code: 'COMP-A', orderId: 'SO-001' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(410);

    const body = await res.json();
    expect(body).toEqual({
      error:
        '이 자재소요 경로는 종료되었습니다. 자재소요 화면(/api/mrp/explode)과 생산계획의 "제조오더 초안 만들기"를 사용하세요.',
      code: 'USE_MRP_EXPLODE',
    });
    expect(mocks.getAdminDb).not.toHaveBeenCalled();
    expect(mocks.mockDb.collection).not.toHaveBeenCalled();
    expect(mocks.mockRunTransaction).not.toHaveBeenCalled();
  });
});
