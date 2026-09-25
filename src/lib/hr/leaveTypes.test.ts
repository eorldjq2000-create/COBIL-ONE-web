import { describe, it, expect } from 'vitest';
import {
  normalizeLeaveType,
  isDeductibleLeaveType,
  countWorkingDays,
  countLeaveHours,
  resolveLeaveBucket,
  LEAVE_TYPES,
} from './leaveTypes';

describe('leaveTypes', () => {
  describe('normalizeLeaveType & isDeductibleLeaveType', () => {
    it('표준 ID를 그대로 반환한다', () => {
      expect(normalizeLeaveType('ANNUAL_DAY')).toBe('ANNUAL_DAY');
      expect(normalizeLeaveType('HALF_AM')).toBe('HALF_AM');
      expect(normalizeLeaveType('MONTHLY')).toBe('MONTHLY');
      expect(normalizeLeaveType('SICK')).toBe('SICK');
    });

    it('옛 한글 값을 표준 ID로 매핑한다', () => {
      expect(normalizeLeaveType('연차')).toBe('ANNUAL_DAY');
      expect(normalizeLeaveType('반차(오전)')).toBe('HALF_AM');
      expect(normalizeLeaveType('반차(오후)')).toBe('HALF_PM');
      expect(normalizeLeaveType('병가')).toBe('SICK');
      expect(normalizeLeaveType('경조사')).toBe('CONDOLE');
      expect(normalizeLeaveType('공가')).toBe('PUBLIC');
    });

    it('잘못된 입력에는 null을 반환한다', () => {
      expect(normalizeLeaveType('')).toBeNull();
      expect(normalizeLeaveType(null)).toBeNull();
      expect(normalizeLeaveType('INVALID_TYPE')).toBeNull();
    });

    it('차감 대상 여부를 판별한다', () => {
      expect(isDeductibleLeaveType('ANNUAL_DAY')).toBe(true);
      expect(isDeductibleLeaveType('연차')).toBe(true);
      expect(isDeductibleLeaveType('HALF_AM')).toBe(true);
      expect(isDeductibleLeaveType('MONTHLY')).toBe(true);
      expect(isDeductibleLeaveType('SICK')).toBe(false);
      expect(isDeductibleLeaveType('CONDOLE')).toBe(false);
      expect(isDeductibleLeaveType('PUBLIC')).toBe(false);
    });
  });

  describe('countWorkingDays', () => {
    it('주말(토/일)은 소정근로일에서 제외한다', () => {
      // 2026-10-05(월) ~ 2026-10-11(일): 월~금 5일, 토~일 2일
      expect(countWorkingDays('2026-10-05', '2026-10-11')).toBe(5);
    });

    it('공휴일 목록에 포함된 날짜는 소정근로일에서 제외한다', () => {
      // 2026-10-07(수) ~ 2026-10-12(월):
      // 10-07(수), 10-08(목), 10-09(금 한글날), 10-10(토), 10-11(일), 10-12(월)
      // 10-09 공휴일 제외 시: 10-07, 10-08, 10-12 = 3일
      expect(countWorkingDays('2026-10-07', '2026-10-12', ['2026-10-09'])).toBe(3);
    });

    it('시작일이 종료일보다 늦으면 0을 반환한다', () => {
      expect(countWorkingDays('2026-10-12', '2026-10-07')).toBe(0);
    });
  });

  describe('countLeaveHours', () => {
    it('반차는 항상 4시간이다', () => {
      expect(countLeaveHours({ type: 'HALF_AM', startDate: '2026-10-07', endDate: '2026-10-07' })).toBe(4);
      expect(countLeaveHours({ type: 'HALF_PM', startDate: '2026-10-07', endDate: '2026-10-07' })).toBe(4);
      expect(countLeaveHours({ type: '반차(오전)', startDate: '2026-10-07', endDate: '2026-10-07' })).toBe(4);
    });

    it('시간 연차는 1~8시간 범위 내에서 요청된 시간을 반환한다', () => {
      expect(countLeaveHours({ type: 'ANNUAL_HOUR', startDate: '2026-10-07', endDate: '2026-10-07', requestedHours: 3 })).toBe(3);
      expect(countLeaveHours({ type: 'ANNUAL_HOUR', startDate: '2026-10-07', endDate: '2026-10-07', requestedHours: 10 })).toBe(8);
      expect(countLeaveHours({ type: 'ANNUAL_HOUR', startDate: '2026-10-07', endDate: '2026-10-07', requestedHours: 0 })).toBe(1);
    });

    it('연차(일)는 소정근로일 x 8시간으로 계산한다', () => {
      // 3일 소정근로일 -> 24시간
      expect(countLeaveHours({
        type: 'ANNUAL_DAY',
        startDate: '2026-10-07',
        endDate: '2026-10-12',
        holidays: ['2026-10-09'],
      })).toBe(24);
    });
  });

  describe('resolveLeaveBucket', () => {
    it('비차감 휴가는 null을 반환한다', () => {
      expect(resolveLeaveBucket({ type: 'SICK', joinDate: '2025-03-01', startDate: '2025-06-01' })).toBeNull();
      expect(resolveLeaveBucket({ type: 'CONDOLE', joinDate: '2025-03-01', startDate: '2025-06-01' })).toBeNull();
    });

    it('MONTHLY 직접 선택 시 항상 MONTHLY 버킷이다', () => {
      expect(resolveLeaveBucket({ type: 'MONTHLY', joinDate: '2025-03-01', startDate: '2025-06-01' })).toBe('MONTHLY');
    });

    it('1년 미만이고 월차 잔여가 충분하면 연차류 신청을 MONTHLY로 지정한다', () => {
      expect(resolveLeaveBucket({
        type: 'ANNUAL_DAY',
        joinDate: '2025-03-02',
        startDate: '2025-08-01',
        monthlyAvailableHours: 16,
        requestedHours: 8,
      })).toBe('MONTHLY');
    });

    it('1년 미만이라도 월차 잔여가 부족하면 ANNUAL 버킷으로 전환한다', () => {
      expect(resolveLeaveBucket({
        type: 'ANNUAL_DAY',
        joinDate: '2025-03-02',
        startDate: '2025-08-01',
        monthlyAvailableHours: 4,
        requestedHours: 8,
      })).toBe('ANNUAL');
    });

    it('1주년 이후 신청은 항상 ANNUAL 버킷이다', () => {
      expect(resolveLeaveBucket({
        type: 'ANNUAL_DAY',
        joinDate: '2025-03-02',
        startDate: '2026-03-02',
        monthlyAvailableHours: 16,
        requestedHours: 8,
      })).toBe('ANNUAL');
    });
  });
});
