import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from './route';
import { NextRequest } from 'next/server';

const mockVerifyUser = vi.fn();
vi.mock('@/lib/api-auth', () => ({
  verifyUser: (...args: any[]) => mockVerifyUser(...args),
}));

const mockDocGet = vi.fn();
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn(() => ({
          get: mockDocGet,
        })),
      })),
    })),
  })),
}));

function assertNoDotsOrUndefined(data: any) {
  if (!data || typeof data !== 'object') return;
  for (const [key, value] of Object.entries(data)) {
    expect(key).not.toContain('.');
    expect(value).not.toBeUndefined();
    if (value && typeof value === 'object' && !(value instanceof Date)) assertNoDotsOrUndefined(value);
  }
}

describe('GET /api/billing/price-notices', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('미인증 시 401 반환', async () => {
    mockVerifyUser.mockResolvedValueOnce({ error: 'Unauthorized', status: 401 });
    const req = new NextRequest('http://localhost/api/billing/price-notices');
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('비소유자(staff 등) 접근 시 403 반환', async () => {
    mockVerifyUser.mockResolvedValueOnce({
      uid: 'u_staff',
      userData: { role: 'staff', company_code: 'c1' },
    });
    const req = new NextRequest('http://localhost/api/billing/price-notices');
    const res = await GET(req);
    expect(res.status).toBe(403);
  });

  it('소유자(master) 정상 조회 시 200 및 고지 목록 반환', async () => {
    mockVerifyUser.mockResolvedValueOnce({
      uid: 'u_master',
      userData: { role: 'master', company_code: 'c1' },
    });
    mockDocGet.mockResolvedValueOnce({
      docs: [
        { id: '2026-11-15', data: () => ({ target_charge_on: '2026-11-15', status: 'PENDING', to_amount: 60000 }) },
      ],
    });

    const req = new NextRequest('http://localhost/api/billing/price-notices');
    const res = await GET(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.notices).toHaveLength(1);
    expect(json.notices[0].id).toBe('2026-11-15');
    assertNoDotsOrUndefined(json);
  });
});
