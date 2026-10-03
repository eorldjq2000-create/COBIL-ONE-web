process.env.CRON_SECRET = 'test-cron-secret-32bytes-secure!';

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
  batchCommit: vi.fn(),
  batchDelete: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { GET } from './route';

describe('GET /api/cron/worm-log-purge', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.batchCommit.mockResolvedValue(undefined);
  });

  it('Authorization 헤더 누락 시 401 반환 및 DB 조회/삭제 0건', async () => {
    const req = new NextRequest('http://localhost:3000/api/cron/worm-log-purge');
    const res = await GET(req);
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toContain('Unauthorized');
    expect(mocks.getAdminDb).not.toHaveBeenCalled();
  });

  it('잘못된 CRON_SECRET 토큰 전달 시 401 반환 및 DB 삭제 0건', async () => {
    const req = new NextRequest('http://localhost:3000/api/cron/worm-log-purge', {
      headers: { authorization: 'Bearer wrong-secret' },
    });
    const res = await GET(req);
    expect(res.status).toBe(401);
    expect(mocks.getAdminDb).not.toHaveBeenCalled();
  });

  it('정상 CRON_SECRET 및 삭제 대상 없을 때 200 및 purgedCount 0 반환', async () => {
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
          })),
        })),
      })),
      batch: vi.fn(() => ({
        delete: mocks.batchDelete,
        commit: mocks.batchCommit,
      })),
    });

    const req = new NextRequest('http://localhost:3000/api/cron/worm-log-purge', {
      headers: { authorization: 'Bearer test-cron-secret-32bytes-secure!' },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.purgedCount).toBe(0);
    expect(mocks.batchDelete).not.toHaveBeenCalled();
  });

  it('10년 경과 아카이브 로그 존재 시 배치 삭제 및 200 반환', async () => {
    const mockRef1 = { path: 'Companies/COMP-A/AuditLogsArchive/log-1' };
    const mockRef2 = { path: 'Companies/COMP-A/AuditLogsArchive/log-2' };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        get: vi.fn().mockResolvedValue({
          docs: [{ id: 'COMP-A' }],
        }),
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            where: vi.fn(() => ({
              limit: vi.fn(() => ({
                get: vi.fn().mockResolvedValue({
                  empty: false,
                  size: 2,
                  docs: [{ ref: mockRef1 }, { ref: mockRef2 }],
                }),
              })),
            })),
          })),
        })),
      })),
      batch: vi.fn(() => ({
        delete: mocks.batchDelete,
        commit: mocks.batchCommit,
      })),
    });

    const req = new NextRequest('http://localhost:3000/api/cron/worm-log-purge', {
      headers: { authorization: 'Bearer test-cron-secret-32bytes-secure!' },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.purgedCount).toBe(2);
    expect(mocks.batchDelete).toHaveBeenCalledTimes(2);
    expect(mocks.batchCommit).toHaveBeenCalled();
  });
});
