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

describe('POST /api/production/shifts-sync - Permission Guard', () => {
  const setMock = vi.fn();
  const commitMock = vi.fn().mockResolvedValue(undefined);
  const scheduleSetMock = vi.fn().mockResolvedValue(undefined);

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn((colName: string) => {
            if (colName === 'ShiftSchedules') {
              return { doc: vi.fn(() => ({ set: scheduleSetMock })) };
            }
            if (colName === 'Users') {
              return {
                get: vi.fn().mockResolvedValue({
                  docs: [{ id: 'staff-1', data: () => ({ user_name: '직원1' }) }],
                }),
              };
            }
            if (colName === 'Attendance') {
              return { doc: vi.fn((id: string) => ({ id })) };
            }
            return {};
          }),
        })),
      })),
      getAll: vi.fn().mockResolvedValue([{
        exists: false,
        id: 'staff-1_2026-10-05',
        data: () => undefined,
      }]),
      batch: vi.fn(() => ({ set: setMock, commit: commitMock })),
    });
  });

  const validPayload = {
    selectedWeek: '2026-10-05',
    scheduleGrid: {
      'staff-1': {
        '2026-10-05': 'DAY',
        '2026-10-06': 'OFF',
        '2026-10-07': 'OFF',
        '2026-10-08': 'OFF',
        '2026-10-09': 'OFF',
        '2026-10-10': 'OFF',
        '2026-10-11': 'OFF',
      },
    },
  };

  it('rejects staff without canWriteProduction with 403 and zero DB writes', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-staff-1',
      userData: {
        uid: 'user-staff-1',
        company_code: 'COMP-A',
        role: 'staff',
        user_name: '일반직원',
      },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const res = await POST(
      new NextRequest('http://localhost:3000/api/production/shifts-sync', {
        method: 'POST',
        body: JSON.stringify(validPayload),
      })
    );

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('canWriteProduction');
    expect(mocks.checkWritePermission).toHaveBeenCalledWith(
      'user-staff-1',
      'COMP-A',
      'canWriteProduction',
      expect.anything()
    );
    expect(scheduleSetMock).toHaveBeenCalledTimes(0);
    expect(setMock).toHaveBeenCalledTimes(0);
    expect(commitMock).toHaveBeenCalledTimes(0);
  });

  it('allows staff with canWriteProduction permission with 200 and performs sync', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-staff-1',
      userData: {
        uid: 'user-staff-1',
        company_code: 'COMP-A',
        role: 'staff',
        user_name: '일반직원',
      },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const res = await POST(
      new NextRequest('http://localhost:3000/api/production/shifts-sync', {
        method: 'POST',
        body: JSON.stringify(validPayload),
      })
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(scheduleSetMock).toHaveBeenCalledTimes(1);
    expect(setMock).toHaveBeenCalledTimes(1);
    expect(commitMock).toHaveBeenCalledTimes(1);
  });
});
