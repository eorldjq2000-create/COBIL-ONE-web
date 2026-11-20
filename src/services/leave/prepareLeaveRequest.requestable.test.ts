import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prepareLeaveRequest, LeaveRequestError, isValidCalendarDate } from './prepareLeaveRequest';
import { clearHolidayCache } from '@/lib/holidays/koreanHolidays';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
  getLeaveBalance: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('./leaveBalance.service', () => ({ getLeaveBalance: mocks.getLeaveBalance }));

describe('services/leave/prepareLeaveRequest requestable', () => {
  const company_code = 'COMP-A';
  const requesterUid = 'user-emp-1';
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    clearHolidayCache();
    process.env = { ...originalEnv };
    process.env.DATA_GO_KR_HOLIDAY_KEY = 'TEST_KEY';

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ response: { body: { items: { item: [] } } } }),
      text: async () => '',
    }));
  });

  const setupUserMock = (userData: any) => {
    const mockDb = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({ exists: userData !== null, data: () => userData }),
        })),
      })),
    };
    mocks.getAdminDb.mockReturnValue(mockDb);
    return mockDb;
  };

  it('관리자 전용 4종은 직원 신청이 400 이고 DB·잔여를 읽지 않는다', async () => {
    const adminOnly = [
      'STRIKE_EXCLUDED',
      'LOCKOUT_UNLAWFUL',
      'ATTENDANCE_CONFIRMED',
      'UNEXCUSED_ABSENCE',
    ] as const;

    for (const type of adminOnly) {
      const payload = { type, start_date: '2026-10-01', end_date: '2026-10-01' };
      try {
        await prepareLeaveRequest({ company_code, requesterUid, payload });
        expect.fail(`Expected LeaveRequestError for ${type}`);
      } catch (err) {
        expect(err).toBeInstanceOf(LeaveRequestError);
        expect((err as LeaveRequestError).status).toBe(400);
        expect((err as LeaveRequestError).code).toBe('LEAVE_TYPE_NOT_REQUESTABLE');
      }
    }

    expect(mocks.getAdminDb).not.toHaveBeenCalled();
    expect(mocks.getLeaveBalance).not.toHaveBeenCalled();
  });

  it('SICK_PAID·SICK_UNPAID 신청은 입사일이 없어도 허용(bucket null)', async () => {
    setupUserMock({ company_code, user_name: '홍길동', work_type: '근무자', join_date: null });

    for (const type of ['SICK_PAID', 'SICK_UNPAID'] as const) {
      const res = await prepareLeaveRequest({
        company_code,
        requesterUid,
        payload: { type, start_date: '2026-10-01', end_date: '2026-10-01' },
      });
      expect(res.data.type).toBe(type);
      expect(res.data.leave_bucket).toBeNull();
      expect(res.data.leave_hours).toBe(8);
    }
  });
});
