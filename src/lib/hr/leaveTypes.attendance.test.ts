import { describe, expect, it } from 'vitest';
import {
  LEAVE_TYPES,
  attendanceOfLeaveType,
  isRequestableLeaveType,
  REQUESTABLE_LEAVE_TYPE_IDS,
  isDeductibleLeaveType,
  resolveLeaveBucket,
} from './leaveTypes';
import { LeaveRequestSchema } from '@/validators/leave.schema';

describe('lib/hr/leaveTypes attendance & requestable', () => {
  it('SICK_PAID 는 PRESENT, SICK_UNPAID 는 ABSENT', () => {
    expect(attendanceOfLeaveType('SICK_PAID')).toEqual({ attendance: 'PRESENT' });
    expect(attendanceOfLeaveType('SICK_UNPAID')).toEqual({ attendance: 'ABSENT' });
  });

  it("기존 SICK·'병가' 는 PRESENT", () => {
    expect(attendanceOfLeaveType('SICK')).toEqual({ attendance: 'PRESENT' });
    expect(attendanceOfLeaveType('병가')).toEqual({ attendance: 'PRESENT' });
  });

  it('관리자 전용 4종은 requestable=false', () => {
    const adminOnly = [
      'STRIKE_EXCLUDED',
      'LOCKOUT_UNLAWFUL',
      'ATTENDANCE_CONFIRMED',
      'UNEXCUSED_ABSENCE',
    ] as const;

    for (const id of adminOnly) {
      const meta = LEAVE_TYPES.find((t) => t.id === id);
      expect(meta?.requestable).toBe(false);
      expect(isRequestableLeaveType(id)).toBe(false);
      expect(REQUESTABLE_LEAVE_TYPE_IDS).not.toContain(id);
    }

    for (const id of ['ANNUAL_DAY', 'SICK', 'SICK_PAID', 'PARENTAL_LEAVE'] as const) {
      expect(isRequestableLeaveType(id)).toBe(true);
    }

    expect(isRequestableLeaveType('XYZ')).toBe(false);
    expect(isRequestableLeaveType(null)).toBe(false);
  });

  it('법 ⑥ 유형은 PRESENT', () => {
    const types = [
      'SHORT_PARENTAL',
      'PREGNANCY_LEAVE',
      'PARENTAL_LEAVE',
      'OCC_INJURY_LEAVE',
      'REDUCED_HOURS_PARENTAL',
      'REDUCED_HOURS_PREGNANCY',
    ] as const;

    for (const id of types) {
      expect(attendanceOfLeaveType(id)).toEqual({ attendance: 'PRESENT' });
    }
  });

  it('쟁의·휴직·결근 분류', () => {
    expect(attendanceOfLeaveType('STRIKE_EXCLUDED').attendance).toBe('EXCLUDE');
    expect(attendanceOfLeaveType('UNPAID_LEAVE_OF_ABSENCE').attendance).toBe('EXCLUDE');
    expect(attendanceOfLeaveType('LOCKOUT_UNLAWFUL').attendance).toBe('PRESENT');
    expect(attendanceOfLeaveType('ATTENDANCE_CONFIRMED').attendance).toBe('PRESENT');
    expect(attendanceOfLeaveType('UNEXCUSED_ABSENCE').attendance).toBe('ABSENT');
  });

  it('기존 유형의 attendance 기본값은 PRESENT', () => {
    const legacyTypes = [
      'ANNUAL_DAY',
      'ANNUAL_HOUR',
      'HALF_AM',
      'HALF_PM',
      'MONTHLY',
      'CONDOLE',
      'PUBLIC',
      'MATERNITY_SPOUSE',
      'MISCARRIAGE_SPOUSE',
      'INFERTILITY',
    ] as const;

    for (const id of legacyTypes) {
      expect(attendanceOfLeaveType(id)).toEqual({ attendance: 'PRESENT' });
    }
  });

  it('매핑 안 되는 유형은 PRESENT 이고 UNMAPPED_LEAVE_TYPE', () => {
    expect(attendanceOfLeaveType('XYZ')).toEqual({ attendance: 'PRESENT', warning: 'UNMAPPED_LEAVE_TYPE' });
    expect(attendanceOfLeaveType(null)).toEqual({ attendance: 'PRESENT', warning: 'UNMAPPED_LEAVE_TYPE' });
    expect(attendanceOfLeaveType(undefined)).toEqual({ attendance: 'PRESENT', warning: 'UNMAPPED_LEAVE_TYPE' });
  });

  it('신설 유형은 모두 차감 대상이 아니고 버킷이 없다', () => {
    const newTypes = [
      'SICK_PAID',
      'SICK_UNPAID',
      'PREGNANCY_LEAVE',
      'PARENTAL_LEAVE',
      'OCC_INJURY_LEAVE',
      'REDUCED_HOURS_PARENTAL',
      'REDUCED_HOURS_PREGNANCY',
      'UNPAID_LEAVE_OF_ABSENCE',
      'STRIKE_EXCLUDED',
      'LOCKOUT_UNLAWFUL',
      'ATTENDANCE_CONFIRMED',
      'UNEXCUSED_ABSENCE',
    ] as const;

    for (const type of newTypes) {
      expect(isDeductibleLeaveType(type)).toBe(false);
      expect(resolveLeaveBucket({ type, joinDate: '2025-01-01', startDate: '2025-06-01' })).toBeNull();
    }
  });

  it('LeaveRequestSchema 는 관리자 전용 유형을 거부하고 SICK_PAID 를 받는다', () => {
    expect(
      LeaveRequestSchema.safeParse({
        type: 'STRIKE_EXCLUDED',
        start_date: '2026-10-01',
        end_date: '2026-10-01',
      }).success
    ).toBe(false);

    expect(
      LeaveRequestSchema.safeParse({
        type: 'SICK_PAID',
        start_date: '2026-10-01',
        end_date: '2026-10-01',
      }).success
    ).toBe(true);
  });
});
