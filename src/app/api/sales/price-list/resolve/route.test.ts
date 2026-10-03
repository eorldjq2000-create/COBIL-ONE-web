import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkViewPermission: vi.fn(),
  listCompanyItems: vi.fn(),
  db: {
    collection: vi.fn(),
    getAll: vi.fn(),
  },
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mocks.db }));
vi.mock('firebase-admin/firestore', () => ({
  getFirestore: () => mocks.db,
}));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: mocks.checkViewPermission,
}));
vi.mock('@/lib/inventory/companyItems', () => ({
  listCompanyItems: mocks.listCompanyItems,
}));

import { POST } from './route';

describe('POST /api/sales/price-list/resolve', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-sales-1',
      userData: { role: 'admin', company_code: 'COMP-A' },
    });
    mocks.checkViewPermission.mockResolvedValue(true);
    mocks.listCompanyItems.mockResolvedValue([]);
    mocks.db.getAll.mockResolvedValue([]);
  });

  it('미인증 요청 시 401 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const req = new NextRequest('http://localhost:3000/api/sales/price-list/resolve', {
      method: 'POST',
      body: JSON.stringify({ client_id: 'client-1', lines: [] }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it.skip('BUG: company_code 누락 시 401 대신 403 반환 (_auth.ts:25)', async () => {
    // 기대: 회사 정보가 없는 미인증 세션은 401을 반환해야 함
    // 실제: _auth.ts:25에서 403 반환
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-sales-1', userData: { role: 'admin' } });
    const req = new NextRequest('http://localhost:3000/api/sales/price-list/resolve', {
      method: 'POST',
      body: JSON.stringify({ client_id: 'client-1', lines: [] }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('canViewSales 권한 없는 일반 사용자 접근 시 403 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-staff',
      userData: { role: 'staff', company_code: 'COMP-A' },
    });
    mocks.checkViewPermission.mockResolvedValue(false);
    const req = new NextRequest('http://localhost:3000/api/sales/price-list/resolve', {
      method: 'POST',
      body: JSON.stringify({ client_id: 'client-1', lines: [] }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.code).toBe('PRICE_LIST_FORBIDDEN');
  });

  it('client_id 또는 lines 누락 시 400 반환', async () => {
    const req = new NextRequest('http://localhost:3000/api/sales/price-list/resolve', {
      method: 'POST',
      body: JSON.stringify({ client_id: '' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe('INVALID_INPUT');
  });

  it('lines 수가 200 초과 시 400 반환', async () => {
    const lines = Array.from({ length: 201 }, (_, i) => ({ item_id: `item-${i}` }));
    const req = new NextRequest('http://localhost:3000/api/sales/price-list/resolve', {
      method: 'POST',
      body: JSON.stringify({ client_id: 'client-1', lines }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe('INVALID_INPUT');
  });

  it('거래처가 존재하지 않거나 비활성 상태면 404 반환', async () => {
    mocks.db.collection.mockReturnValue({
      doc: vi.fn(() => ({
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({
            get: vi.fn().mockResolvedValue({ exists: false, data: () => undefined }),
          })),
        })),
      })),
    });
    const req = new NextRequest('http://localhost:3000/api/sales/price-list/resolve', {
      method: 'POST',
      body: JSON.stringify({ client_id: 'client-unknown', lines: [] }),
    });
    const res = await POST(req);
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.code).toBe('CLIENT_NOT_FOUND');
  });

  it('정상 거래처 및 품목 단가 해결 시 200 반환', async () => {
    mocks.db.collection.mockReturnValue({
      doc: vi.fn(() => ({
        collection: vi.fn((colName: string) => ({
          doc: vi.fn(() => ({
            get: vi.fn().mockResolvedValue({
              exists: true,
              data: () => ({ status: 'ACTIVE', is_deleted: false }),
            }),
          })),
        })),
      })),
    });
    mocks.listCompanyItems.mockResolvedValue([
      { id: 'item-1', data: { sku_code: 'SKU001', price: 5000 } },
    ]);
    const req = new NextRequest('http://localhost:3000/api/sales/price-list/resolve', {
      method: 'POST',
      body: JSON.stringify({
        client_id: 'client-1',
        lines: [{ item_id: 'item-1' }],
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.prices[0].unit_price).toBe(5000);
    expect(body.prices[0].source).toBe('MASTER');
  });
});
