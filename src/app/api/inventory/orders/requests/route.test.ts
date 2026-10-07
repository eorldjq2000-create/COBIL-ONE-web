import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const get = vi.fn();
  const where = vi.fn();
  const orderBy = vi.fn();
  const limit = vi.fn();
  const colMock = { where, orderBy, limit, get };
  const docMock = vi.fn(() => ({
    collection: vi.fn(() => colMock),
  }));
  const collectionMock = vi.fn(() => ({
    doc: docMock,
  }));
  return {
    verifyUser: vi.fn(),
    checkWritePermission: vi.fn(),
    get,
    where,
    orderBy,
    limit,
    colMock,
    docMock,
    collectionMock,
  };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/firebaseAdmin', () => ({
  db: {
    collection: mocks.collectionMock,
  },
}));

import { GET } from './route';

describe('GET /api/inventory/orders/requests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.where.mockReturnValue(mocks.colMock);
    mocks.orderBy.mockReturnValue(mocks.colMock);
    mocks.limit.mockReturnValue(mocks.colMock);
  });

  it('rejects unauthenticated request with 401', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });
    const res = await GET(new NextRequest('http://localhost/api/inventory/orders/requests'));
    expect(res.status).toBe(401);
  });

  it('ignores query company code and uses auth company_code', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'u1',
      userData: { company_code: 'REAL_CC', role: 'admin' },
    });
    mocks.get.mockResolvedValue({ docs: [] });

    const res = await GET(new NextRequest('http://localhost/api/inventory/orders/requests?company_code=FAKE_CC'));
    expect(res.status).toBe(200);
    expect(mocks.collectionMock).toHaveBeenCalledWith('Companies');
    expect(mocks.docMock).toHaveBeenCalledWith('REAL_CC');
  });

  it('returns all requests for admin', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'admin_1',
      userData: { company_code: 'CC1', role: 'admin' },
    });
    const fakeDocs = [
      { id: 'r1', data: () => ({ item_id: 'i1', quantity: 2, status: 'PENDING', created_by: 'admin_1', created_at: '2026-10-01T00:00:00Z' }) },
      { id: 'r2', data: () => ({ item_id: 'i2', quantity: 5, status: 'PENDING', created_by: 'other_user', created_at: '2026-10-02T00:00:00Z' }) },
    ];
    mocks.get.mockResolvedValue({ docs: fakeDocs });

    const res = await GET(new NextRequest('http://localhost/api/inventory/orders/requests'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.requests).toHaveLength(2);
  });

  it('returns only own requests for non-admin', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user_1',
      userData: { company_code: 'CC1', role: 'staff' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);
    const fakeDocs = [
      { id: 'r1', data: () => ({ item_id: 'i1', quantity: 2, status: 'PENDING', created_by: 'user_1', created_at: '2026-10-01T00:00:00Z' }) },
      { id: 'r2', data: () => ({ item_id: 'i2', quantity: 5, status: 'PENDING', created_by: 'other_user', created_at: '2026-10-02T00:00:00Z' }) },
    ];
    mocks.get.mockResolvedValue({ docs: fakeDocs });

    const res = await GET(new NextRequest('http://localhost/api/inventory/orders/requests'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.requests).toHaveLength(1);
    expect(body.requests[0].id).toBe('r1');
  });

  it('filters by status and performs in-memory descending sort', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'admin_1',
      userData: { company_code: 'CC1', role: 'master' },
    });
    const fakeDocs = [
      { id: 'older', data: () => ({ item_id: 'i1', quantity: 2, status: 'PENDING', created_by: 'u1', created_at: '2026-10-01T00:00:00Z' }) },
      { id: 'newer', data: () => ({ item_id: 'i2', quantity: 3, status: 'PENDING', created_by: 'u1', created_at: '2026-10-05T00:00:00Z' }) },
    ];
    mocks.get.mockResolvedValue({ docs: fakeDocs });

    const res = await GET(new NextRequest('http://localhost/api/inventory/orders/requests?status=PENDING'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(mocks.where).toHaveBeenCalledWith('status', '==', 'PENDING');
    expect(body.requests[0].id).toBe('newer');
    expect(body.requests[1].id).toBe('older');
  });

  it('returns 400 for disallowed status', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'admin_1',
      userData: { company_code: 'CC1', role: 'master' },
    });
    const res = await GET(new NextRequest('http://localhost/api/inventory/orders/requests?status=FOOBAR'));
    expect(res.status).toBe(400);
  });
});
