process.env.CRON_SECRET = 'test-cron-secret-32bytes-secure!';

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  companiesGet: vi.fn(),
  logsGet: vi.fn(),
  batchDelete: vi.fn(),
  batchCommit: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
    collection: vi.fn((colName: string) => {
      if (colName === 'Companies') {
        return {
          get: mocks.companiesGet,
        };
      }
      if (colName === 'SystemLogs') {
        return {
          where: vi.fn(() => ({
            where: vi.fn(() => ({
              limit: vi.fn(() => ({
                get: mocks.logsGet,
              })),
            })),
          })),
        };
      }
      return {};
    }),
    batch: vi.fn(() => ({
      delete: mocks.batchDelete,
      commit: mocks.batchCommit,
    })),
  })),
}));

import { GET } from './route';

describe('GET /api/cron/sweep-audit-logs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.batchCommit.mockResolvedValue(undefined);
  });

  it('인증 헤더 누락 시 401 반환 및 DB 조회 미호출', async () => {
    const req = new NextRequest('http://localhost/api/cron/sweep-audit-logs');
    const res = await GET(req);
    expect(res.status).toBe(401);
    expect(mocks.companiesGet).not.toHaveBeenCalled();
    expect(mocks.batchCommit).not.toHaveBeenCalled();
  });

  it('잘못된 CRON_SECRET 토큰 전달 시 401 반환', async () => {
    const req = new NextRequest('http://localhost/api/cron/sweep-audit-logs', {
      headers: { authorization: 'Bearer wrong-secret' },
    });
    const res = await GET(req);
    expect(res.status).toBe(401);
    expect(mocks.companiesGet).not.toHaveBeenCalled();
  });

  it('만료된 감사 로그가 없을 때 deletedCount: 0 및 200 반환', async () => {
    mocks.companiesGet.mockResolvedValue({
      docs: [{ id: 'COMP-A' }],
    });
    mocks.logsGet.mockResolvedValue({
      empty: true,
      docs: [],
    });

    const req = new NextRequest('http://localhost/api/cron/sweep-audit-logs', {
      headers: { authorization: 'Bearer test-cron-secret-32bytes-secure!' },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.deletedCount).toBe(0);
    expect(mocks.batchDelete).not.toHaveBeenCalled();
    expect(mocks.batchCommit).not.toHaveBeenCalled();
  });

  it('30일 이상 경과한 SystemLogs 일괄 삭제 (200 OK)', async () => {
    mocks.companiesGet.mockResolvedValue({
      docs: [{ id: 'COMP-A' }, { id: 'COMP-B' }],
    });
    const logDoc1 = { id: 'log-1', ref: { path: 'SystemLogs/log-1' } };
    const logDoc2 = { id: 'log-2', ref: { path: 'SystemLogs/log-2' } };

    mocks.logsGet
      .mockResolvedValueOnce({ empty: false, docs: [logDoc1, logDoc2] })
      .mockResolvedValueOnce({ empty: true, docs: [] });

    const req = new NextRequest('http://localhost/api/cron/sweep-audit-logs', {
      headers: { authorization: 'Bearer test-cron-secret-32bytes-secure!' },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.deletedCount).toBe(2);
    expect(mocks.batchDelete).toHaveBeenCalledTimes(2);
    expect(mocks.batchCommit).toHaveBeenCalledTimes(1);
  });
});
