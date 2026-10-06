import { describe, it, expect, vi, beforeEach } from 'vitest';
import { POST } from './route';

const {
  mockVerifyUser,
  mockAdd,
  mockCollection,
  mockDoc,
  mockGetAdminDb,
  mockHasPermission,
  mockLogWORMEvent,
} = vi.hoisted(() => {
  const mockAddFn = vi.fn();
  const mockCollFn = vi.fn().mockReturnValue({ add: mockAddFn });
  const mockDocFn = vi.fn().mockReturnValue({ collection: mockCollFn });
  return {
    mockVerifyUser: vi.fn(),
    mockAdd: mockAddFn,
    mockCollection: mockCollFn,
    mockDoc: mockDocFn,
    mockGetAdminDb: vi.fn().mockReturnValue({
      collection: vi.fn().mockReturnValue({ doc: mockDocFn })
    }),
    mockHasPermission: vi.fn(),
    mockLogWORMEvent: vi.fn(),
  };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mockVerifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mockGetAdminDb }));
vi.mock('@/utils/permissions/clientPermissions', () => ({ hasPermission: mockHasPermission }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mockLogWORMEvent }));

describe('POST /api/audit/access-log-reviews', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('권한 없음 403·쓰기 0', async () => {
    mockVerifyUser.mockResolvedValue({ userData: { role: 'staff', company_code: 'TEST' } });
    mockHasPermission.mockReturnValue(false);

    const req = new Request('http://localhost', {
      method: 'POST',
      body: JSON.stringify({ period: { from: '2026-10-01', to: '2026-10-02' }, result: 'OK', note: '' })
    });
    const res = await POST(req as any);
    expect(res.status).toBe(403);
    expect(mockAdd).not.toHaveBeenCalled();
    expect(mockLogWORMEvent).not.toHaveBeenCalled();
  });

  it('정상 → 문서 + WORM 1건', async () => {
    mockVerifyUser.mockResolvedValue({ uid: 'master-uid', userData: { role: 'master', company_code: 'TEST' } });
    mockLogWORMEvent.mockResolvedValue({ logId: 'worm1', wormHash: 'hash' });

    const req = new Request('http://localhost', {
      method: 'POST',
      body: JSON.stringify({ period: { from: '2026-10-01', to: '2026-10-02' }, result: 'ISSUE_FOUND', note: 'memo', findings: [{}] })
    });
    const res = await POST(req as any);
    expect(res.status).toBe(200);
    expect(mockAdd).toHaveBeenCalledTimes(1);
    expect(mockLogWORMEvent).toHaveBeenCalledTimes(1);
  });
});
