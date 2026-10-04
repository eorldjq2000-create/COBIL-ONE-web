import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GET } from './route';

const DAY = 24 * 60 * 60 * 1000;
const ts = (daysAgo: number) => ({ toDate: () => new Date(Date.now() - daysAgo * DAY) });

const { mockCollection, mockCollectionGroup, mockBatchDelete, mockBatchCommit, mockInvites } = vi.hoisted(() => {
  const mockInvites: { id: string; data: Record<string, unknown> }[] = [];
  const mockBatchDelete = vi.fn();
  const mockBatchCommit = vi.fn().mockResolvedValue(undefined);
  const mockCollectionGroup = vi.fn();
  const inviteDocs = () =>
    mockInvites.map((i) => ({ id: i.id, ref: { id: i.id }, data: () => i.data }));
  const mockCollection = vi.fn((name: string) => {
    if (name === 'Companies') {
      return {
        get: vi.fn().mockResolvedValue({ size: 1, docs: [{ id: 'COMP-A' }] }),
        doc: () => ({
          collection: () => ({
            where: () => ({ get: vi.fn().mockImplementation(async () => ({ docs: inviteDocs() })) }),
          }),
        }),
      };
    }
    return {};
  });
  return { mockCollection, mockCollectionGroup, mockBatchDelete, mockBatchCommit, mockInvites };
});

vi.mock('@/lib/firebase-admin', () => {
  const db = {
    collection: mockCollection,
    collectionGroup: mockCollectionGroup,
    batch: () => ({ delete: mockBatchDelete, commit: mockBatchCommit }),
  };
  return { adminDb: db, getAdminDb: () => db };
});

describe('GET /api/cron/purge-staff-invites', () => {
  const originalEnv = { ...process.env };
  const SECRET = 'valid-test-cron-secret-2026';

  beforeEach(() => {
    vi.clearAllMocks();
    mockInvites.length = 0;
    process.env.CRON_SECRET = SECRET;
  });
  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('인증 없으면 401, 삭제 0', async () => {
    const res = await GET(new Request('http://localhost/api/cron/purge-staff-invites'));
    expect(res.status).toBe(401);
    expect(mockCollection).not.toHaveBeenCalled();
    expect(mockBatchDelete).not.toHaveBeenCalled();
  });

  it('만료 91일 PENDING 만 삭제하고 나머지는 유지, collectionGroup 호출 0회', async () => {
    mockInvites.push(
      { id: 'old', data: { status: 'PENDING', expires_at: ts(91) } },
      { id: 'recent', data: { status: 'PENDING', expires_at: ts(89) } },
      { id: 'future', data: { status: 'PENDING', expires_at: ts(-5) } },
      { id: 'noexp', data: { status: 'PENDING' } },
    );
    const res = await GET(
      new Request('http://localhost/api/cron/purge-staff-invites', {
        headers: { authorization: `Bearer ${SECRET}` },
      }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ companies: 1, purged: 1 });
    expect(mockBatchDelete).toHaveBeenCalledTimes(1);
    expect(mockBatchDelete).toHaveBeenCalledWith({ id: 'old' });
    expect(mockCollectionGroup).not.toHaveBeenCalled();
  });
});
