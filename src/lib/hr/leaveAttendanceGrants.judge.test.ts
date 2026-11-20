import { describe, expect, it } from 'vitest';
import { addDaysCivil, type LeaveGrant, type LeaveMode } from './leaveEntitlement';
import { LEAVE_ATTENDANCE_EFFECTIVE_FROM, type AttendanceDay, type AttendanceInput } from './leaveAttendanceRate';
import { computeLeaveGrantsWithAttendance, isJudgedGrant, judgeLeaveGrants } from './leaveAttendanceGrants';

function fill(days: Record<string, AttendanceDay>, from: string, toInclusive: string, day: AttendanceDay) {
  for (let d = from; d <= toInclusive; d = addDaysCivil(d, 1)) days[d] = day;
  return days;
}
const EX: AttendanceInput = { days: {}, basisHistory: [], firstPunchDate: null };
const ABSENT: AttendanceDay = { scheduled: true, leave: 'ABSENT' };
const EXCLUDE: AttendanceDay = { scheduled: true, leave: 'EXCLUDE' };
const ABS75 = fill({}, '2025-01-01', '2025-03-16', ABSENT);
const MONTHLY1: LeaveGrant = { bucket: 'MONTHLY', days: 1, grantDate: '2025-02-01', expireDate: '2025-12-31', basis: 'MONTHLY_ACCRUAL' };
const ANNUAL1: LeaveGrant = { bucket: 'ANNUAL', days: 15, grantDate: '2026-01-01', expireDate: '2026-12-31', basis: 'ANNIVERSARY' };
const judge = (asOf: string, days: Record<string, AttendanceDay> = {},
  o: { joinDate?: string; mode?: LeaveMode; today?: string; eff?: string } = {}) => judgeLeaveGrants({
  joinDate: o.joinDate ?? '2025-01-01', asOf, mode: o.mode ?? 'HIRE_DATE',
  attendance: { input: { ...EX, days }, today: o.today ?? '2030-01-01', effectiveFrom: o.eff ?? '2025-01-01' },
});

describe('judgeLeaveGrants — 부여마다 판정 결과(PGR160)', () => {
  it('개근한 달은 월차 1일을 그대로 주고 판정 근거를 함께 돌려준다', () => {
    expect(judge('2025-02-01')).toEqual([{
      source: MONTHLY1, grant: MONTHLY1, judged: true, periodStart: '2025-01-01',
      tally: { scheduledTotal: 31, excluded: 0, workdays: 31, attended: 31, absentDates: [], projected: false, warnings: [] },
      perfectMonths: 1, reason: null,
    }]);
  });

  it('하루 결근한 달은 월차 0 이고 사유 MONTH_NOT_PERFECT 다', () => {
    const [j] = judge('2025-02-01', { '2025-01-10': ABSENT });
    expect([j.grant, j.perfectMonths, j.reason]).toEqual([null, 0, 'MONTH_NOT_PERFECT']);
    expect([j.tally?.attended, j.tally?.absentDates]).toEqual([30, ['2025-01-10']]);
  });

  it('소정일이 모두 제외된 달은 NO_WORKDAYS 로 0 이고 부여 목록에서 빠진다', () => {
    const days = fill({}, '2025-02-01', '2025-02-28', EXCLUDE);
    expect(judge('2025-03-01', days).map((j) => [j.source.grantDate, j.grant !== null, j.reason]))
      .toEqual([['2025-02-01', true, null], ['2025-03-01', false, 'NO_WORKDAYS']]);
    const grants = computeLeaveGrantsWithAttendance({
      joinDate: '2025-01-01', asOf: '2025-03-01', mode: 'HIRE_DATE',
      attendance: { input: { ...EX, days }, today: '2030-01-01', effectiveFrom: '2025-01-01' },
    });
    expect(grants.map((g) => g.grantDate)).toEqual(['2025-02-01']);
  });

  it('80% 미만이면 12번째 달 개근 수만큼 LOW_ATTENDANCE_MONTHLY 로 준다', () => {
    const [j] = judge('2026-01-01', ABS75);
    expect(j.source).toEqual(ANNUAL1);
    expect(j.grant).toEqual({ bucket: 'ANNUAL', days: 1, grantDate: '2026-01-01', expireDate: '2026-12-31', basis: 'LOW_ATTENDANCE_MONTHLY' });
    expect([j.judged, j.periodStart, j.perfectMonths, j.reason]).toEqual([true, '2025-01-01', 1, null]);
    expect([j.tally?.scheduledTotal, j.tally?.workdays, j.tally?.attended, j.tally?.absentDates.length]).toEqual([365, 365, 290, 75]);
  });

  it('80% 미만이고 개근한 달이 없으면 0 이고 사유 BELOW_80_NO_PERFECT_MONTH 다', () => {
    const [j] = judge('2026-01-01', { ...ABS75, '2025-12-10': ABSENT });
    expect([j.grant, j.perfectMonths, j.reason, j.tally?.attended]).toEqual([null, 0, 'BELOW_80_NO_PERFECT_MONTH', 289]);
  });

  it('1년 내내 제외 기간이면 연차도 NO_WORKDAYS 로 0 이다', () => {
    const [j] = judge('2026-01-01', fill({}, '2025-01-01', '2025-12-31', EXCLUDE));
    expect([j.grant, j.perfectMonths, j.reason]).toEqual([null, null, 'NO_WORKDAYS']);
    expect([j.tally?.scheduledTotal, j.tally?.excluded, j.tally?.workdays]).toEqual([365, 365, 0]);
  });

  it('제외 기간 때문에 소정일 대비 80% 미만이면 비례 시간으로 준다', () => {
    const [j] = judge('2026-01-01', fill({}, '2025-01-01', '2025-04-10', EXCLUDE));
    expect(j.grant).toEqual({ ...ANNUAL1, days: 11, hours: 88 });
    expect([j.perfectMonths, j.reason]).toEqual([null, null]);
  });

  it('시행일 전 부여는 판정하지 않고 그대로 돌려준다', () => {
    const [j] = judge('2026-01-01', ABS75, { eff: '2026-01-02' });
    expect(j).toEqual({ source: j.source, grant: j.source, judged: false, periodStart: null, tally: null, perfectMonths: null, reason: null });
    expect(j.source).toEqual(ANNUAL1);
  });

  it('FISCAL 비례분은 판정하지 않고 월차만 판정한다', () => {
    const list = judge('2026-01-01', {}, { joinDate: '2025-07-01', mode: 'FISCAL_JAN1' });
    expect(list.map((j) => [j.source.basis, j.judged]))
      .toEqual([...Array.from({ length: 6 }, () => ['MONTHLY_ACCRUAL', true]), ['FISCAL_PRORATED', false]]);
  });

  it('판정 기간 끝이 오늘 뒤면 부여와 집계에 예상 표시를 단다', () => {
    const [j] = judge('2025-02-01', {}, { today: '2025-01-15' });
    expect([j.grant?.projected, j.tally?.projected]).toEqual([true, true]);
  });

  it('isJudgedGrant 는 시행일 당일·이후이고 FISCAL 비례분이 아닐 때만 참이고, 입사일이 없으면 빈 목록이다', () => {
    const prorated: LeaveGrant = { ...ANNUAL1, basis: 'FISCAL_PRORATED' };
    expect([
      isJudgedGrant(ANNUAL1, '2026-01-01'), isJudgedGrant(ANNUAL1, '2026-01-02'),
      isJudgedGrant(prorated, '2000-01-01'), isJudgedGrant(ANNUAL1, LEAVE_ATTENDANCE_EFFECTIVE_FROM),
    ]).toEqual([true, false, false, false]);
    expect(judgeLeaveGrants({ joinDate: null, asOf: '2026-01-01', mode: 'HIRE_DATE', attendance: { input: EX, today: '2026-01-01' } })).toEqual([]);
  });
});
