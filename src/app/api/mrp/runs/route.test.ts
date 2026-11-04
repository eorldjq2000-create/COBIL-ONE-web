import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const getDocMock = vi.fn();
  const getQueryMock = vi.fn();
  const limitMock = vi.fn(() => ({ get: getQueryMock }));
  const orderByMock = vi.fn(() => ({ limit: limitMock }));
  const docMock = vi.fn(() => ({
    get: getDocMock,
    collection: vi.fn(() => ({
      doc: vi.fn((id: string) => ({
        get: () => getDocMock(id),
      })),
      orderBy: orderByMock,
    })),
  }));

  const mockDb = {
    collection: vi.fn(() => ({
      doc: docMock,
    })),
  };

  return {
    verifyUser: vi.fn(),
    checkViewPermission: vi.fn(),
    mockDb,
    getDocMock,
    getQueryMock,
    limitMock,
    orderByMock,
    docMock,
  };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.mockDb }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: mocks.checkViewPermission,
}));

import { GET } from './route';

describe('GET /api/mrp/runs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkViewPermission.mockResolvedValue(true);
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-admin',
      userData: { company_code: 'COMP-A', role: 'admin' },
    });
  });

  it('인증 없음 401 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

    const req = new NextRequest('http://localhost:3000/api/mrp/runs');
    const res = await GET(req);

    expect(res.status).toBe(401);
  });

  it('조회 권한 없는 직원 403 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-staff',
      userData: { company_code: 'COMP-A', role: 'staff' },
    });
    mocks.checkViewPermission.mockResolvedValue(false);

    const req = new NextRequest('http://localhost:3000/api/mrp/runs');
    const res = await GET(req);

    expect(res.status).toBe(403);
  });

  it('목록 20개 제한 및 정렬 조회', async () => {
    const mockDocs = [
      {
        id: 'run-1',
        data: () => ({
          productId: 'PROD-1',
          qty: 10,
          dueDate: '2026-10-20',
          totalEstimatedCost: 50000,
          materials: [
            { preferredVendorId: 'V1', vendorStatus: '확인됨' },
            { vendorStatus: '거래처 미지정' },
          ],
          ['createdAt']: { toDate: () => new Date('2026-10-01T00:00:00Z') },
        }),
      },
    ];

    mocks.getQueryMock.mockResolvedValue({ docs: mockDocs });

    const req = new NextRequest('http://localhost:3000/api/mrp/runs');
    const res = await GET(req);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(mocks.orderByMock).toHaveBeenCalledWith('createdAt', 'desc');
    expect(mocks.limitMock).toHaveBeenCalledWith(20);
    expect(body.runs).toHaveLength(1);
    expect(body.runs[0].runId).toBe('run-1');
    expect(body.runs[0].unassignedVendorCount).toBe(1);
  });

  it('runId 단건 조회 성공', async () => {
    mocks.getDocMock.mockResolvedValue({
      exists: true,
      id: 'run-target',
      data: () => ({
        source: { type: 'MANUAL' },
        productId: 'PROD-TARGET',
        qty: 5,
        dueDate: '2026-10-15',
        materials: [],
        totalEstimatedCost: 1000,
        flags: {},
        cycleItems: [],
        createdBy: 'user-1',
      }),
    });

    const req = new NextRequest('http://localhost:3000/api/mrp/runs?runId=run-target');
    const res = await GET(req);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.run).toBeDefined();
    expect(body.run.productId).toBe('PROD-TARGET');
  });

  it('없는 runId 조회 시 404 반환', async () => {
    mocks.getDocMock.mockResolvedValue({
      exists: false,
    });

    const req = new NextRequest('http://localhost:3000/api/mrp/runs?runId=non-existent');
    const res = await GET(req);

    expect(res.status).toBe(404);
  });
});
