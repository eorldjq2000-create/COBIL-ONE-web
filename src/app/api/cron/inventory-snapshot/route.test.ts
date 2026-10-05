process.env.CRON_SECRET = 'test-cron-secret-32bytes-secure!';

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  createMonthlyInventorySnapshot: vi.fn(),
  companiesGet: vi.fn(),
}));

vi.mock('@/services/snapshot.service', () => ({
  createMonthlyInventorySnapshot: mocks.createMonthlyInventorySnapshot,
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
    collection: vi.fn(() => ({
      limit: vi.fn(() => ({
        startAfter: vi.fn(() => ({
          get: mocks.companiesGet,
        })),
        get: mocks.companiesGet,
      })),
    })),
  })),
}));

import { POST } from './route';

describe('POST /api/cron/inventory-snapshot', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createMonthlyInventorySnapshot.mockResolvedValue({ snapshotId: 'snap-1' });
  });

  it('인증 헤더 누락 시 401 반환 및 스냅샷 서비스 미호출', async () => {
    const req = new NextRequest('http://localhost/api/cron/inventory-snapshot', { method: 'POST' });
    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(mocks.createMonthlyInventorySnapshot).not.toHaveBeenCalled();
  });

  it('잘못된 CRON_SECRET 토큰 전달 시 401 반환', async () => {
    const req = new NextRequest('http://localhost/api/cron/inventory-snapshot', {
      method: 'POST',
      headers: { authorization: 'Bearer wrong-secret' },
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(mocks.createMonthlyInventorySnapshot).not.toHaveBeenCalled();
  });

  it('정상 CRON_SECRET 호출 시 회사 목록별 재고 스냅샷 생성 (200 OK)', async () => {
    mocks.companiesGet.mockResolvedValue({
      empty: false,
      docs: [{ id: 'COMP-A' }, { id: 'COMP-B' }],
    });

    const req = new NextRequest('http://localhost/api/cron/inventory-snapshot', {
      method: 'POST',
      headers: { authorization: 'Bearer test-cron-secret-32bytes-secure!' },
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.processedCount).toBe(2);
    expect(mocks.createMonthlyInventorySnapshot).toHaveBeenCalledWith('COMP-A');
    expect(mocks.createMonthlyInventorySnapshot).toHaveBeenCalledWith('COMP-B');
  });

  it('특정 회사 스냅샷 실패 시에도 중단 없이 후속 회사 계속 처리 (내결함성)', async () => {
    mocks.companiesGet.mockResolvedValue({
      empty: false,
      docs: [{ id: 'COMP-FAIL' }, { id: 'COMP-SUCCESS' }],
    });
    mocks.createMonthlyInventorySnapshot
      .mockRejectedValueOnce(new Error('Snapshot DB Error'))
      .mockResolvedValueOnce({ snapshotId: 'snap-2' });

    const req = new NextRequest('http://localhost/api/cron/inventory-snapshot', {
      method: 'POST',
      headers: { authorization: 'Bearer test-cron-secret-32bytes-secure!' },
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.processedCount).toBe(2);
    expect(mocks.createMonthlyInventorySnapshot).toHaveBeenCalledTimes(2);
  });

  it('DB 조회 중 크래시 발생 시 500 Internal Server Error 반환', async () => {
    mocks.companiesGet.mockRejectedValue(new Error('Firestore connection failed'));

    const req = new NextRequest('http://localhost/api/cron/inventory-snapshot', {
      method: 'POST',
      headers: { authorization: 'Bearer test-cron-secret-32bytes-secure!' },
    });
    const res = await POST(req);
    expect(res.status).toBe(500);
    const data = await res.json();
    expect(data.error).toBe('재고 스냅샷 생성 중 서버 오류가 발생했습니다.');
  });
});
