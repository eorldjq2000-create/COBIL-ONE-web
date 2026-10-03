process.env.CRON_SECRET = 'test-cron-secret-32bytes-secure!';

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
  batchSet: vi.fn(),
  batchDelete: vi.fn(),
  batchCommit: vi.fn(),
  serverTimestamp: vi.fn(() => 'server-timestamp-mock'),
}));

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: mocks.serverTimestamp },
}));

import { GET } from './route';

describe('GET /api/cron/worm-log-archive', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.batchCommit.mockResolvedValue(undefined);
  });

  it('Authorization 헤더 누락 시 401 반환 및 DB 조회/아카이브 0건', async () => {
    const req = new NextRequest('http://localhost:3000/api/cron/worm-log-archive');
    const res = await GET(req);
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toContain('Unauthorized');
    expect(mocks.getAdminDb).not.toHaveBeenCalled();
  });

  it('잘못된 CRON_SECRET 토큰 전달 시 401 반환 및 DB 조작 0건', async () => {
    const req = new NextRequest('http://localhost:3000/api/cron/worm-log-archive', {
      headers: { authorization: 'Bearer wrong-secret' },
    });
    const res = await GET(req);
    expect(res.status).toBe(401);
    expect(mocks.getAdminDb).not.toHaveBeenCalled();
  });

  it('정상 CRON_SECRET 및 아카이브 대상 없을 때 200 및 archivedCount 0 반환', async () => {
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        get: vi.fn().mockResolvedValue({
          docs: [{ id: 'COMP-A' }],
        }),
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            where: vi.fn(() => ({
              limit: vi.fn(() => ({
                get: vi.fn().mockResolvedValue({ empty: true, size: 0, docs: [] }),
              })),
            })),
            doc: vi.fn(() => ({})),
          })),
        })),
      })),
      batch: vi.fn(() => ({
        set: mocks.batchSet,
        delete: mocks.batchDelete,
        commit: mocks.batchCommit,
      })),
    });

    const req = new NextRequest('http://localhost:3000/api/cron/worm-log-archive', {
      headers: { authorization: 'Bearer test-cron-secret-32bytes-secure!' },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.archivedCount).toBe(0);
    expect(mocks.batchSet).not.toHaveBeenCalled();
    expect(mocks.batchDelete).not.toHaveBeenCalled();
  });

  it('5년 경과 감사 로그 존재 시 Archive 로 복사 후 원본 삭제 및 200 반환', async () => {
    const mockDoc1 = {
      id: 'log-1',
      ref: { path: 'Companies/COMP-A/AuditLogs/log-1' },
      data: () => ({ actionType: 'LOGIN', operator_uid: 'user-1' }),
    };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        get: vi.fn().mockResolvedValue({
          docs: [{ id: 'COMP-A' }],
        }),
        doc: vi.fn(() => ({
          collection: vi.fn((colName: string) => ({
            where: vi.fn(() => ({
              limit: vi.fn(() => ({
                get: vi.fn().mockResolvedValue({
                  empty: false,
                  size: 1,
                  docs: [mockDoc1],
                }),
              })),
            })),
            doc: vi.fn((docId: string) => ({ id: docId, path: `archive/${docId}` })),
          })),
        })),
      })),
      batch: vi.fn(() => ({
        set: mocks.batchSet,
        delete: mocks.batchDelete,
        commit: mocks.batchCommit,
      })),
    });

    const req = new NextRequest('http://localhost:3000/api/cron/worm-log-archive', {
      headers: { authorization: 'Bearer test-cron-secret-32bytes-secure!' },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.archivedCount).toBe(1);
    expect(mocks.batchSet).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        actionType: 'LOGIN',
        operator_uid: 'user-1',
        archived_at: 'server-timestamp-mock',
      })
    );
    expect(mocks.batchDelete).toHaveBeenCalledWith(mockDoc1.ref);
    expect(mocks.batchCommit).toHaveBeenCalled();
  });
});
