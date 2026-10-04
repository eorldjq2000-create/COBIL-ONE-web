import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { POST } from './route';

describe('POST /api/production/shifts-sync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const offGridRest = {
    '2026-09-22': 'OFF',
    '2026-09-23': 'OFF',
    '2026-09-24': 'OFF',
    '2026-09-25': 'OFF',
    '2026-09-26': 'OFF',
    '2026-09-27': 'OFF',
  };

  function mockDbWith(existingSnap: any, setMock: any) {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'admin-1',
      userData: { company_code: 'COMP-A', role: 'admin', user_name: '관리자' },
    });
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn((colName: string) => {
            if (colName === 'ShiftSchedules') return { doc: vi.fn(() => ({ set: vi.fn().mockResolvedValue(undefined) })) };
            if (colName === 'Users') return { get: vi.fn().mockResolvedValue({ docs: [{ id: 'staff-1', data: () => ({ user_name: '직원' }) }] }) };
            if (colName === 'Attendance') return { doc: vi.fn((id: string) => ({ id })) };
            return {};
          }),
        })),
      })),
      getAll: vi.fn().mockResolvedValue([existingSnap]),
      batch: vi.fn(() => ({ set: setMock, commit: vi.fn().mockResolvedValue(undefined) })),
    });
  }

  it('기존 근태 문서에 실제 체크인이 있으면 덮어쓰지 않고 변경 0건', async () => {
    const setMock = vi.fn();
    mockDbWith({
      exists: true,
      id: 'staff-1_2026-09-21',
      data: () => ({ uid: 'staff-1', check_in: '08:50', status: 'NORMAL' }),
    }, setMock);

    const res = await POST(new NextRequest('http://localhost:3000/api/production/shifts-sync', {
      method: 'POST',
      body: JSON.stringify({
        selectedWeek: '2026-09-21',
        scheduleGrid: { 'staff-1': { '2026-09-21': 'DAY', ...offGridRest } },
      }),
    }));

    expect(res.status).toBe(200);
    expect(setMock).toHaveBeenCalledTimes(0);
  });

  it('기존 동기화 문서(synced_from_shift: true, status: SCHEDULED)는 갱신', async () => {
    const setMock = vi.fn();
    mockDbWith({
      exists: true,
      id: 'staff-1_2026-09-21',
      data: () => ({ uid: 'staff-1', shift_type: 'DAY', status: 'SCHEDULED', synced_from_shift: true }),
    }, setMock);

    const res = await POST(new NextRequest('http://localhost:3000/api/production/shifts-sync', {
      method: 'POST',
      body: JSON.stringify({
        selectedWeek: '2026-09-21',
        scheduleGrid: { 'staff-1': { '2026-09-21': 'NIGHT', ...offGridRest } },
      }),
    }));

    expect(res.status).toBe(200);
    expect(setMock).toHaveBeenCalledTimes(1);
    expect(setMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ status: 'SCHEDULED', shift_type: 'NIGHT', synced_from_shift: true }),
      { merge: true }
    );
  });

  it('신규 생성 시 status는 PRESENT가 아닌 SCHEDULED로 저장', async () => {
    const setMock = vi.fn();
    mockDbWith({ exists: false, id: 'staff-1_2026-09-21', data: () => undefined }, setMock);

    const res = await POST(new NextRequest('http://localhost:3000/api/production/shifts-sync', {
      method: 'POST',
      body: JSON.stringify({
        selectedWeek: '2026-09-21',
        scheduleGrid: { 'staff-1': { '2026-09-21': 'DAY', ...offGridRest } },
      }),
    }));

    expect(res.status).toBe(200);
    expect(setMock).toHaveBeenCalledTimes(1);
    expect(setMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ status: 'SCHEDULED', synced_from_shift: true }),
      { merge: true }
    );
  });
});
