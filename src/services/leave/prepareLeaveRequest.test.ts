import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prepareLeaveRequest, LeaveRequestError, isValidCalendarDate } from './prepareLeaveRequest';
import { clearHolidayCache } from '@/lib/holidays/koreanHolidays';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
  getLeaveBalance: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('./leaveBalance.service', () => ({ getLeaveBalance: mocks.getLeaveBalance }));

describe('services/leave/prepareLeaveRequest', () => {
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

  it('1. 입사일이 없는 직원의 연차 신청 시 400 (JOIN_DATE_MISSING)', async () => {
    setupUserMock({ company_code, user_name: '홍길동', work_type: '근무자', join_date: null });
    const payload = { type: 'ANNUAL_DAY', start_date: '2026-10-01', end_date: '2026-10-01' };
    await expect(prepareLeaveRequest({ company_code, requesterUid, payload })).rejects.toThrow(LeaveRequestError);
    try {
      await prepareLeaveRequest({ company_code, requesterUid, payload });
    } catch (err: any) {
      expect(err.status).toBe(400);
      expect(err.code).toBe('JOIN_DATE_MISSING');
    }
  });

  it('2. 입사일이 없는 직원이라도 병가(SICK) 신청은 허용 (200/성공 및 bucket null)', async () => {
    setupUserMock({ company_code, user_name: '홍길동', work_type: '근무자', join_date: null });
    const payload = { type: 'SICK', start_date: '2026-10-01', end_date: '2026-10-01', reason: '감기 몸살' };
    const res = await prepareLeaveRequest({ company_code, requesterUid, payload });
    expect(res.data.type).toBe('SICK');
    expect(res.data.leave_bucket).toBeNull();
    expect(res.data.leave_hours).toBe(8);
  });

  it('3. 잔여 연차가 부족한 경우 400 (INSUFFICIENT_BALANCE)', async () => {
    setupUserMock({ company_code, user_name: '김철수', work_type: '근무자', join_date: '2025-01-01' });
    mocks.getLeaveBalance.mockResolvedValue({
      monthly: { available_hours: 0, period_start: '2025-01-01', period_end: '2025-12-31' },
      annual: { available_hours: 8, period_start: '2026-01-01', period_end: '2026-12-31' },
    });
    const payload = { type: 'ANNUAL_DAY', start_date: '2026-10-01', end_date: '2026-10-02' };
    try {
      await prepareLeaveRequest({ company_code, requesterUid, payload });
      expect.fail('Should throw 400');
    } catch (err: any) {
      expect(err.status).toBe(400);
      expect(err.code).toBe('INSUFFICIENT_BALANCE');
    }
  });

  it('4. 퇴직자(work_type: 퇴직자)는 신청 불가 403', async () => {
    setupUserMock({ company_code, user_name: '퇴사자', work_type: '퇴직자', join_date: '2020-01-01' });
    await expect(prepareLeaveRequest({ company_code, requesterUid, payload: { type: 'ANNUAL_DAY', start_date: '2026-10-01', end_date: '2026-10-01' } })).rejects.toThrow();
  });

  it('5. 버킷 기간 경계를 초과하는 신청 시 400', async () => {
    setupUserMock({ company_code, user_name: '이영희', work_type: '근무자', join_date: '2025-01-01' });
    mocks.getLeaveBalance.mockResolvedValue({
      monthly: { available_hours: 0, period_start: '2025-01-01', period_end: '2025-12-31' },
      annual: { available_hours: 40, period_start: '2026-01-01', period_end: '2026-12-31' },
    });
    await expect(prepareLeaveRequest({ company_code, requesterUid, payload: { type: 'ANNUAL_DAY', start_date: '2026-12-30', end_date: '2027-01-03' } })).rejects.toThrow();
  });

  it('6. dry_run: true인 경우 저장 데이터와 계산 요약을 반환', async () => {
    setupUserMock({ company_code, user_name: '이영희', work_type: '근무자', join_date: '2025-01-01' });
    mocks.getLeaveBalance.mockResolvedValue({
      monthly: { available_hours: 0, period_start: '2025-01-01', period_end: '2025-12-31' },
      annual: { available_hours: 40, period_start: '2026-01-01', period_end: '2026-12-31' },
    });
    const res = await prepareLeaveRequest({ company_code, requesterUid, payload: { type: 'HALF_AM', start_date: '2026-10-01', end_date: '2026-10-01', dry_run: true } });
    expect(res.dry_run).toBe(true);
    expect(res.summary.bucket).toBe('ANNUAL');
    expect(res.summary.leave_hours).toBe(4);
  });

  it('7. 시간 연차(ANNUAL_HOUR) 1~8시간 범위 검증', async () => {
    setupUserMock({ company_code, user_name: '박시간', work_type: '근무자', join_date: '2025-01-01' });
    await expect(prepareLeaveRequest({ company_code, requesterUid, payload: { type: 'ANNUAL_HOUR', start_date: '2026-10-01', end_date: '2026-10-01', leave_hours: 9 } })).rejects.toThrow(LeaveRequestError);
  });

  it('8. 실존하지 않는 달력 날짜(2월 30일 등) 신청 시 400', async () => {
    setupUserMock({ company_code, user_name: '달력오류', work_type: '근무자', join_date: '2025-01-01' });
    expect(isValidCalendarDate('2026-02-30')).toBe(false);
    expect(isValidCalendarDate('2026-04-31')).toBe(false);
    expect(isValidCalendarDate('2026-02-28')).toBe(true);
    expect(isValidCalendarDate('2024-02-29')).toBe(true);
    await expect(prepareLeaveRequest({ company_code, requesterUid, payload: { type: 'ANNUAL_DAY', start_date: '2026-02-30', end_date: '2026-02-30' } })).rejects.toThrow('실존하지 않는 날짜');
  });

  it('9. 시작일이 종료일보다 뒤거나 신청 기간이 365일 초과 시 400', async () => {
    setupUserMock({ company_code, user_name: '기간오류', work_type: '근무자', join_date: '2025-01-01' });
    await expect(prepareLeaveRequest({ company_code, requesterUid, payload: { type: 'ANNUAL_DAY', start_date: '2026-10-10', end_date: '2026-10-05' } })).rejects.toThrow('시작일은 종료일보다 이전');
    await expect(prepareLeaveRequest({ company_code, requesterUid, payload: { type: 'SICK', start_date: '2025-01-01', end_date: '2026-01-05' } })).rejects.toThrow('최대 365일');
  });

  it('10. 2026-09-23~2026-09-28 연차 신청 시 global fetch 목(추석 3일+대체공휴일)으로 공휴일·주말 제외 계산 (1일=8시간)', async () => {
    setupUserMock({ company_code, user_name: '추석직원', work_type: '근무자', join_date: '2024-01-01' });
    mocks.getLeaveBalance.mockResolvedValue({
      monthly: { available_hours: 0, period_start: '2024-01-01', period_end: '2024-12-31' },
      annual: { available_hours: 80, period_start: '2026-01-01', period_end: '2026-12-31' },
    });

    vi.mocked(global.fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        response: {
          body: {
            items: {
              item: [
                { dateName: '추석', isHoliday: 'Y', locdate: 20260924 },
                { dateName: '추석', isHoliday: 'Y', locdate: 20260925 },
                { dateName: '추석', isHoliday: 'Y', locdate: 20260926 },
                { dateName: '대체공휴일', isHoliday: 'Y', locdate: 20260928 },
              ],
            },
          },
        },
      }),
      text: async () => '',
    } as any);

    const res = await prepareLeaveRequest({
      company_code, requesterUid,
      payload: { type: 'ANNUAL_DAY', start_date: '2026-09-23', end_date: '2026-09-28' },
    });

    expect(res.data.leave_hours).toBe(8);
    expect(res.summary.excluded_holidays).toEqual(['2026-09-24', '2026-09-25', '2026-09-26', '2026-09-28']);
    expect(res.summary.holiday_check).toBe('COMPLETED');
  });

  it('11. 다음 기간(다음 해) 사전 신청 시 신청 시작일 기준으로 버킷 및 잔여 판정', async () => {
    setupUserMock({ company_code, user_name: '사전신청자', work_type: '근무자', join_date: '2025-01-01' });
    mocks.getLeaveBalance.mockImplementation((_cc: string, _uid: string, asOf: string) => {
      expect(asOf).toBe('2027-02-01');
      return Promise.resolve({
        monthly: { available_hours: 0, period_start: '2025-01-01', period_end: '2025-12-31' },
        annual: { available_hours: 120, period_start: '2027-01-01', period_end: '2027-12-31' },
      });
    });
    const res = await prepareLeaveRequest({ company_code, requesterUid, payload: { type: 'ANNUAL_DAY', start_date: '2027-02-01', end_date: '2027-02-02' } });
    expect(res.data.leave_hours).toBe(16);
    expect(res.data.leave_bucket).toBe('ANNUAL');
    expect(res.summary.remaining_after).toBe(104);
  });
});
