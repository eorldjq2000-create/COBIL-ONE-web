import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from './route';
import { POST } from '../access-log-reviews/route';

const {
  mockVerifyUser,
  mockGetAdminDb,
  mockAdd,
  mockLoadDay,
  mockVerifyDay,
  mockFindAnomalies,
  mockLogWORMEvent,
} = vi.hoisted(() => {
  const addFn = vi.fn().mockResolvedValue({ id: 'mock-review-doc' });
  const subColFn = vi.fn().mockReturnValue({ add: addFn });
  const docFn = vi.fn().mockReturnValue({ collection: subColFn });
  const colFn = vi.fn().mockReturnValue({ doc: docFn });

  return {
    mockVerifyUser: vi.fn(),
    mockGetAdminDb: vi.fn().mockReturnValue({ collection: colFn }),
    mockAdd: addFn,
    mockLoadDay: vi.fn(),
    mockVerifyDay: vi.fn(),
    mockFindAnomalies: vi.fn(),
    mockLogWORMEvent: vi.fn(),
  };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mockVerifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mockGetAdminDb }));
vi.mock('@/lib/audit/accessLogSeal', () => ({
  loadDay: mockLoadDay,
  verifyDay: mockVerifyDay,
  findAnomalies: mockFindAnomalies,
}));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mockLogWORMEvent }));

describe('GET /api/audit/access-logs (실제 권한 판정)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockLoadDay.mockResolvedValue([]);
    mockVerifyDay.mockResolvedValue('OK');
    mockFindAnomalies.mockReturnValue([]);
  });

  it('① role staff · custom_permissions 없음 → 403 · 로더 호출 0', async () => {
    mockVerifyUser.mockResolvedValue({
      uid: 'staff-uid',
      userData: { role: 'staff', company_code: 'TEST_CO' },
    });

    const req = new Request('http://localhost/api/audit/access-logs?from=2026-10-01&to=2026-10-02');
    const res = await GET(req as any);

    expect(res.status).toBe(403);
    expect(mockLoadDay).not.toHaveBeenCalled();
    expect(mockVerifyDay).not.toHaveBeenCalled();
  });

  it('② staff + custom_permissions.canManageSettings: true → 200', async () => {
    mockVerifyUser.mockResolvedValue({
      uid: 'staff-audit-mgr',
      userData: {
        role: 'staff',
        company_code: 'TEST_CO',
        custom_permissions: { canManageSettings: true },
      },
    });

    const req = new Request('http://localhost/api/audit/access-logs?from=2026-10-01&to=2026-10-02');
    const res = await GET(req as any);

    expect(res.status).toBe(200);
    expect(mockLoadDay).toHaveBeenCalled();
  });

  it('③ role admin → 200', async () => {
    mockVerifyUser.mockResolvedValue({
      uid: 'admin-uid',
      userData: { role: 'admin', company_code: 'TEST_CO' },
    });

    const req = new Request('http://localhost/api/audit/access-logs?from=2026-10-01&to=2026-10-02');
    const res = await GET(req as any);

    expect(res.status).toBe(200);
    expect(mockLoadDay).toHaveBeenCalled();
  });
});

describe('POST /api/audit/access-log-reviews (실제 권한 판정)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockLogWORMEvent.mockResolvedValue({ logId: 'worm1', wormHash: 'hash1' });
  });

  it('① role staff · custom_permissions 없음 → 403 · 쓰기/WORM 호출 0', async () => {
    mockVerifyUser.mockResolvedValue({
      uid: 'staff-uid',
      userData: { role: 'staff', company_code: 'TEST_CO' },
    });

    const req = new Request('http://localhost/api/audit/access-log-reviews', {
      method: 'POST',
      body: JSON.stringify({
        period: { from: '2026-10-01', to: '2026-10-02' },
        result: 'OK',
        note: 'staff try',
      }),
    });
    const res = await POST(req as any);

    expect(res.status).toBe(403);
    expect(mockAdd).not.toHaveBeenCalled();
    expect(mockLogWORMEvent).not.toHaveBeenCalled();
  });

  it('② staff + custom_permissions.canManageSettings: true → 200', async () => {
    mockVerifyUser.mockResolvedValue({
      uid: 'staff-audit-mgr',
      userData: {
        role: 'staff',
        company_code: 'TEST_CO',
        custom_permissions: { canManageSettings: true },
      },
    });

    const req = new Request('http://localhost/api/audit/access-log-reviews', {
      method: 'POST',
      body: JSON.stringify({
        period: { from: '2026-10-01', to: '2026-10-02' },
        result: 'OK',
        note: 'audit review by staff with canManageSettings',
      }),
    });
    const res = await POST(req as any);

    expect(res.status).toBe(200);
    expect(mockAdd).toHaveBeenCalledTimes(1);
    expect(mockLogWORMEvent).toHaveBeenCalledTimes(1);
  });
});
