import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from './route';

const {
  mockVerifyUser,
  mockGetAdminDb,
  mockHasPermission,
  mockLoadDay,
  mockVerifyDay,
  mockFindAnomalies,
} = vi.hoisted(() => {
  return {
    mockVerifyUser: vi.fn(),
    mockGetAdminDb: vi.fn(),
    mockHasPermission: vi.fn(),
    mockLoadDay: vi.fn(),
    mockVerifyDay: vi.fn(),
    mockFindAnomalies: vi.fn(),
  };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mockVerifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mockGetAdminDb }));
vi.mock('@/utils/permissions/clientPermissions', () => ({ hasPermission: mockHasPermission }));
vi.mock('@/lib/audit/accessLogSeal', () => ({
  loadDay: mockLoadDay,
  verifyDay: mockVerifyDay,
  findAnomalies: mockFindAnomalies,
}));

describe('GET /api/audit/access-logs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('일반 직원 403·읽기 0', async () => {
    mockVerifyUser.mockResolvedValue({ userData: { role: 'staff', company_code: 'TEST' } });
    mockHasPermission.mockReturnValue(false);

    const req = new Request('http://localhost/api/audit/access-logs?from=2026-10-01&to=2026-10-02');
    const res = await GET(req as any);
    expect(res.status).toBe(403);
    expect(mockLoadDay).not.toHaveBeenCalled();
  });

  it('32일 기간 400', async () => {
    mockVerifyUser.mockResolvedValue({ userData: { role: 'master', company_code: 'TEST' } });
    const req = new Request('http://localhost/api/audit/access-logs?from=2026-09-01&to=2026-10-03');
    const res = await GET(req as any);
    expect(res.status).toBe(400);
  });

  it('정상 200 + 이상징후 계산', async () => {
    mockVerifyUser.mockResolvedValue({ userData: { role: 'master', company_code: 'TEST' } });
    mockGetAdminDb.mockReturnValue({});
    mockLoadDay.mockResolvedValue([{ id: 'doc1', data: {} }]);
    mockVerifyDay.mockResolvedValue('OK');
    mockFindAnomalies.mockReturnValue([{ type: 'OFF_HOURS', date: '2026-10-01', uid: 'user1', count: 1 }]);

    const req = new Request('http://localhost/api/audit/access-logs?from=2026-10-01&to=2026-10-02');
    const res = await GET(req as any);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.days).toHaveLength(2);
    expect(data.anomalies).toHaveLength(1);
    expect(mockLoadDay).toHaveBeenCalled();
  });
});
