import { describe, expect, it } from 'vitest';
import { addDaysCivil, computeLeaveGrants } from './leaveEntitlement';
import { LEAVE_ATTENDANCE_EFFECTIVE_FROM, type AttendanceDay, type AttendanceInput } from './leaveAttendanceRate';
import { computeLeaveGrantsWithAttendance } from './leaveAttendanceGrants';

function fill(days: Record<string, AttendanceDay>, from: string, toInclusive: string, day: AttendanceDay) {
  for (let d = from; d <= toInclusive; d = addDaysCivil(d, 1)) days[d] = day;
  return days;
}
const EX: AttendanceInput = { days: {}, basisHistory: [], firstPunchDate: null };
const ABSENT: AttendanceDay = { scheduled: true, leave: 'ABSENT' };
const EXCLUDE: AttendanceDay = { scheduled: true, leave: 'EXCLUDE' };
const LOW = 'LOW_ATTENDANCE_MONTHLY' as const;
const ABS75_2025 = fill({}, '2025-01-01', '2025-03-16', ABSENT);
const joinDate = '2025-01-01';
const mode = 'HIRE_DATE' as const;
const att = (input: AttendanceInput, today = '2030-01-01', effectiveFrom = '2025-01-01') => ({
  input,
  today,
  effectiveFrom,
});

describe('leaveAttendanceGrants', () => {
  it('attendance 미전달이면 computeLeaveGrants 와 같다', () => {
    const cases = [
      { joinDate: '2024-07-01', mode: 'HIRE_DATE' as const, asOf: '2025-06-15' },
      { joinDate: '2024-07-01', mode: 'HIRE_DATE' as const, asOf: '2027-03-01' },
      { joinDate: '2024-07-01', mode: 'FISCAL_JAN1' as const, asOf: '2026-02-01' },
    ];
    for (const c of cases) {
      expect(computeLeaveGrantsWithAttendance(c)).toEqual(computeLeaveGrants(c));
    }
  });

  it('모든 날 출근이면 attendance 를 줘도 기존 결과와 같다', () => {
    const cases = [
      { joinDate: '2024-07-01', mode: 'HIRE_DATE' as const, asOf: '2025-06-15' },
      { joinDate: '2024-07-01', mode: 'HIRE_DATE' as const, asOf: '2027-03-01' },
      { joinDate: '2024-07-01', mode: 'FISCAL_JAN1' as const, asOf: '2026-02-01' },
    ];
    for (const c of cases) {
      expect(computeLeaveGrantsWithAttendance({ ...c, attendance: att(EX, '2030-01-01', '2024-01-01') })).toEqual(
        computeLeaveGrants(c),
      );
    }
  });

  it('80% 미만이면 1주년 ANNUAL 15일이 없고, 12번째 달이 개근이면 ANNUAL 버킷 LOW_ATTENDANCE_MONTHLY 1일', () => {
    const res = computeLeaveGrantsWithAttendance({
      joinDate,
      mode,
      asOf: '2026-01-01',
      attendance: att({ ...EX, days: ABS75_2025 }),
    });
    expect(res).toEqual([
      { bucket: 'ANNUAL', days: 1, grantDate: '2026-01-01', expireDate: '2026-12-31', basis: LOW },
    ]);
  });

  it('첫 1년 1~11번째 달은 대체분에서 다시 세지 않는다', () => {
    const res = computeLeaveGrantsWithAttendance({
      joinDate,
      mode,
      asOf: '2026-01-01',
      attendance: att({ ...EX, days: ABS75_2025 }),
    });
    expect(res.find((g) => g.basis === LOW)?.days).toBe(1);
  });

  it('1년 미만 개근 아닌 달은 월차 미부여', () => {
    const res = computeLeaveGrantsWithAttendance({
      joinDate,
      mode,
      asOf: '2025-12-31',
      attendance: att({ ...EX, days: ABS75_2025 }),
    });
    expect(res.filter((g) => g.bucket === 'MONTHLY').map((g) => g.grantDate)).toEqual([
      '2025-05-01',
      '2025-06-01',
      '2025-07-01',
      '2025-08-01',
      '2025-09-01',
      '2025-10-01',
      '2025-11-01',
      '2025-12-01',
    ]);
  });

  it('2년차가 80% 미만이면 다음 주년에 개근 월수만큼 LOW_ATTENDANCE_MONTHLY, 소멸은 다음 주년 전날', () => {
    const days = fill({}, '2026-01-01', '2026-03-16', ABSENT);
    const res2027 = computeLeaveGrantsWithAttendance({
      joinDate,
      mode,
      asOf: '2027-01-01',
      attendance: att({ ...EX, days }),
    });
    const res2026 = computeLeaveGrantsWithAttendance({
      joinDate,
      mode,
      asOf: '2026-01-01',
      attendance: att({ ...EX, days }),
    });
    expect(res2027).toEqual([
      { bucket: 'ANNUAL', days: 9, grantDate: '2027-01-01', expireDate: '2027-12-31', basis: LOW },
    ]);
    expect(res2026).toEqual([
      { bucket: 'ANNUAL', days: 15, grantDate: '2026-01-01', expireDate: '2026-12-31', basis: 'ANNIVERSARY' },
    ]);
  });

  it('출근율은 넘었지만 제외일이 있어 A<0.8·S_total 이면 ANNIVERSARY 에 hours 가 비례로 붙는다', () => {
    const days = fill({}, '2025-01-01', '2025-04-10', EXCLUDE);
    const res = computeLeaveGrantsWithAttendance({
      joinDate,
      mode,
      asOf: '2026-01-01',
      attendance: att({ ...EX, days }),
    });
    expect(res).toEqual([
      { bucket: 'ANNUAL', days: 11, hours: 88, grantDate: '2026-01-01', expireDate: '2026-12-31', basis: 'ANNIVERSARY' },
    ]);
  });

  it('기간 전부가 제외면 미발생', () => {
    const days = fill({}, '2025-01-01', '2025-12-31', EXCLUDE);
    const res = computeLeaveGrantsWithAttendance({
      joinDate,
      mode,
      asOf: '2026-01-01',
      attendance: att({ ...EX, days }),
    });
    expect(res).toEqual([]);
  });

  it('FISCAL_JAN1 도 전년도 출근율을 따른다', () => {
    const days = fill({}, '2025-01-01', '2025-03-16', ABSENT);
    const res = computeLeaveGrantsWithAttendance({
      joinDate: '2024-07-01',
      mode: 'FISCAL_JAN1',
      asOf: '2026-01-01',
      attendance: att({ ...EX, days }),
    });
    expect(res).toEqual([
      { bucket: 'ANNUAL', days: 7, grantDate: '2026-01-01', expireDate: '2026-12-31', basis: LOW },
    ]);
  });

  it('FISCAL 비례분은 판정 없이 지금과 같다', () => {
    const days = fill({}, '2024-07-01', '2024-12-31', ABSENT);
    const params = { joinDate: '2024-07-01', mode: 'FISCAL_JAN1' as const, asOf: '2025-01-01' };
    const res = computeLeaveGrantsWithAttendance({
      ...params,
      attendance: att({ ...EX, days }, '2030-01-01', '2024-01-01'),
    });
    const base = computeLeaveGrants(params).find((g) => g.basis === 'FISCAL_PRORATED');
    expect(res.find((g) => g.basis === 'FISCAL_PRORATED')).toEqual(base);
    expect(base?.days).toBe(8);
  });

  it('부여일이 시행일 전이면 판정 없이 지금 결과', () => {
    const params = { joinDate, mode, asOf: '2026-01-01' };
    const res = computeLeaveGrantsWithAttendance({
      ...params,
      attendance: att({ ...EX, days: ABS75_2025 }, '2030-01-01', '2026-01-02'),
    });
    expect(res).toEqual(computeLeaveGrants(params));
  });

  it('시행일을 넘기지 않으면 상수 기본값이라 판정하지 않는다', () => {
    const params = { joinDate, mode, asOf: '2026-01-01' };
    const res = computeLeaveGrantsWithAttendance({
      ...params,
      attendance: { input: { ...EX, days: ABS75_2025 }, today: '2030-01-01' },
    });
    expect(res).toEqual(computeLeaveGrants(params));
    expect(LEAVE_ATTENDANCE_EFFECTIVE_FROM).toBe('9999-12-31');
  });

  it('판정 기간이 today 뒤까지 이어지면 projected=true', () => {
    const res = computeLeaveGrantsWithAttendance({
      joinDate,
      mode,
      asOf: '2026-01-01',
      attendance: att(EX, '2025-06-30', '2025-01-01'),
    });
    expect(res).toEqual([
      { bucket: 'ANNUAL', days: 15, grantDate: '2026-01-01', expireDate: '2026-12-31', basis: 'ANNIVERSARY', projected: true },
    ]);
  });
});
