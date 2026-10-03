import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  qmsDenied: vi.fn(),
  queryGet: vi.fn(),
  where: vi.fn(),
  limit: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('@/lib/qms/qmsPermission', () => ({
  qmsDenied: mocks.qmsDenied,
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn(() => {
          const queryObj: any = {
            where: mocks.where.mockImplementation(() => queryObj),
            limit: mocks.limit.mockImplementation(() => queryObj),
            get: mocks.queryGet,
            isEqual: vi.fn(() => true),
          };
          return queryObj;
        }),
      })),
    })),
  })),
}));

import { GET } from './route';

describe('GET /api/qms/lots', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-qms-1',
      userData: {
        role: 'manager',
        company_code: 'COMP-A',
      },
    });
    mocks.qmsDenied.mockResolvedValue(null);
    mocks.queryGet.mockResolvedValue({
      docs: [
        { id: 'lot-1', data: () => ({ lot_number: 'LOT-202610-001', quality_status: 'RELEASED', sku_code: 'SKU-01' }) },
      ],
    });
  });

  it('미인증 시 401 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const req = new NextRequest('http://localhost/api/qms/lots');
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('company_code 누락 시 401 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { role: 'admin' },
    });
    const req = new NextRequest('http://localhost/api/qms/lots');
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('QMS 열람 권한 없을 때 403 반환', async () => {
    mocks.qmsDenied.mockResolvedValue(NextResponse.json({ error: '품질 권한이 없습니다.' }, { status: 403 }));
    const req = new NextRequest('http://localhost/api/qms/lots');
    const res = await GET(req);
    expect(res.status).toBe(403);
  });

  it('파라미터 없는 기본 요청 시 전체 로트 목록 반환 (200 OK)', async () => {
    const req = new NextRequest('http://localhost/api/qms/lots');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.items).toHaveLength(1);
    expect(data.items[0].lot_number).toBe('LOT-202610-001');
  });

  it('lot_number 조건으로 단일 로트 검색', async () => {
    const req = new NextRequest('http://localhost/api/qms/lots?lot_number=LOT-202610-001');
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(mocks.where).toHaveBeenCalledWith('lot_number', '==', 'LOT-202610-001');
  });

  it('quality_status 및 sku_code 필터링 검색', async () => {
    const req = new NextRequest('http://localhost/api/qms/lots?quality_status=RELEASED');
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(mocks.where).toHaveBeenCalledWith('quality_status', '==', 'RELEASED');
  });
});
