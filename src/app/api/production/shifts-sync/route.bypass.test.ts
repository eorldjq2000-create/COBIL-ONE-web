import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));

import { POST } from './route';

describe('SEC-BYPASS: shifts-sync route permission check', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('user_name이 관리자여도 role이 일반 직원(staff)이고 권한 없으면 403 및 쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'impostor-1',
      userData: { company_code: 'COMP-A', role: 'staff', user_name: '관리자' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const scheduleSetMock = vi.fn();
    const batchSetMock = vi.fn();
    const batchCommitMock = vi.fn();

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            doc: vi.fn(() => ({ set: scheduleSetMock })),
          })),
        })),
      })),
      batch: vi.fn(() => ({ set: batchSetMock, commit: batchCommitMock })),
    });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/production/shifts-sync', {
        method: 'POST',
        body: JSON.stringify({
          selectedWeek: '2026-09-21',
          scheduleGrid: { 'staff-1': { '2026-09-21': 'DAY' } },
        }),
      })
    );

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('근무표 작성 권한이 없습니다');
    expect(scheduleSetMock).toHaveBeenCalledTimes(0);
    expect(batchSetMock).toHaveBeenCalledTimes(0);
    expect(batchCommitMock).toHaveBeenCalledTimes(0);
  });
});
