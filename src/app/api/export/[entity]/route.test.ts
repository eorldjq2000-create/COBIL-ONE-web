import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const {
  mockVerifyUser,
  mockCheckRateLimit,
  mockCheckViewPermission,
  mockCollectionGet,
  mockDbInstance,
} = vi.hoisted(() => {
  const mockVerifyUser = vi.fn();
  const mockCheckRateLimit = vi.fn();
  const mockCheckViewPermission = vi.fn();
  const mockCollectionGet = vi.fn();

  const mockTargetCol: any = {
    limit: vi.fn().mockImplementation(() => ({
      get: mockCollectionGet,
    })),
  };
  const mockCompanyDoc = {
    collection: vi.fn().mockReturnValue(mockTargetCol),
  };
  const mockDbInstance = {
    collection: vi.fn().mockImplementation((name: string) =>
      name === 'Companies' ? { doc: vi.fn().mockReturnValue(mockCompanyDoc) } : { doc: vi.fn() }
    ),
  };

  return {
    mockVerifyUser,
    mockCheckRateLimit,
    mockCheckViewPermission,
    mockCollectionGet,
    mockDbInstance,
  };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mockVerifyUser }));
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: mockCheckRateLimit }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mockCheckViewPermission }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mockDbInstance }));

import { GET } from './route';

describe('GET /api/export/[entity]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCheckRateLimit.mockResolvedValue({ success: true, remaining: 19 });
    mockCheckViewPermission.mockResolvedValue(true);
    mockCollectionGet.mockResolvedValue({ docs: [] });
  });

  it('returns 401 when unauthorized', async () => {
    mockVerifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });
    const req = new NextRequest('http://localhost/api/export/clients');
    const res = await GET(req, { params: Promise.resolve({ entity: 'clients' }) });
    expect(res.status).toBe(401);
  });

  it('returns 404 when requesting non-whitelisted entity', async () => {
    mockVerifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP_A', uid: 'user_1', role: 'admin' },
    });
    const req = new NextRequest('http://localhost/api/export/users');
    const res = await GET(req, { params: Promise.resolve({ entity: 'users' }) });
    expect(res.status).toBe(404);
  });

  it('returns 429 when rate limit exceeded', async () => {
    mockVerifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP_A', uid: 'user_1' },
    });
    mockCheckRateLimit.mockResolvedValue({ success: false, remaining: 0 });
    const req = new NextRequest('http://localhost/api/export/clients');
    const res = await GET(req, { params: Promise.resolve({ entity: 'clients' }) });
    expect(res.status).toBe(429);
  });

  it('returns 403 and reads 0 Firestore documents when view permission is denied', async () => {
    mockVerifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP_A', uid: 'user_1', role: 'employee' },
    });
    mockCheckViewPermission.mockResolvedValue(false);
    const req = new NextRequest('http://localhost/api/export/clients');
    const res = await GET(req, { params: Promise.resolve({ entity: 'clients' }) });
    expect(res.status).toBe(403);
    expect(mockCollectionGet).not.toHaveBeenCalled();
  });

  it('returns 200 CSV with headers and Content-Disposition', async () => {
    mockVerifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP_A', uid: 'user_1', role: 'admin' },
    });
    mockCollectionGet.mockResolvedValue({
      docs: [
        {
          id: 'client-1',
          data: () => ({ client_name: '고객사A', business_number: '123-45-67890' }),
        },
      ],
    });

    const req = new NextRequest('http://localhost/api/export/clients?format=csv');
    const res = await GET(req, { params: Promise.resolve({ entity: 'clients' }) });
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('text/csv; charset=utf-8');
    expect(res.headers.get('Content-Disposition')).toMatch(/attachment; filename="clients-\d{8}\.csv"/);

    const arrayBuffer = await res.arrayBuffer();
    const buf = Buffer.from(arrayBuffer);
    expect(buf[0]).toBe(0xEF);
    expect(buf[1]).toBe(0xBB);
    expect(buf[2]).toBe(0xBF);

    const bodyText = buf.toString('utf-8');
    expect(bodyText).toContain('거래처명');
    expect(bodyText).toContain('고객사A');
  });

  it('truncates to 5000 docs and sets X-Export-Truncated: 1 when over 5000 docs', async () => {
    mockVerifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP_A', uid: 'user_1', role: 'admin' },
    });

    const mockDocs = Array.from({ length: 5001 }, (_, i) => ({
      id: `doc-${i}`,
      data: () => ({ client_name: `고객사-${i}`, business_number: `123-${i}` }),
    }));
    mockCollectionGet.mockResolvedValue({ docs: mockDocs });

    const req = new NextRequest('http://localhost/api/export/clients');
    const res = await GET(req, { params: Promise.resolve({ entity: 'clients' }) });
    expect(res.status).toBe(200);
    expect(res.headers.get('X-Export-Truncated')).toBe('1');

    const bodyText = await res.text();
    const rows = bodyText.replace(/^\uFEFF/, '').trim().split('\r\n');
    // 헤더 1행 + 5000건 데이터 = 5001행
    expect(rows.length).toBe(5001);
  });
});
