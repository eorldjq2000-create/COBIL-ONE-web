import { describe, expect, it } from 'vitest';
import { addDaysCivil } from './leaveEntitlement';
import {
  basisOn,
  isPerfectMonth,
  judgeRate,
  proportionalHours,
  tallyAttendance,
  type AttendanceDay,
  type AttendanceInput,
} from './leaveAttendanceRate';

function fill(days: Record<string, AttendanceDay>, from: string, toInclusive: string, day: AttendanceDay) {
  for (let d = from; d <= toInclusive; d = addDaysCivil(d, 1)) days[d] = day;
  return days;
}
const EX: AttendanceInput = { days: {}, basisHistory: [], firstPunchDate: null };
const ABSENT: AttendanceDay = { scheduled: true, leave: 'ABSENT' };
const EXCLUDE: AttendanceDay = { scheduled: true, leave: 'EXCLUDE' };
const PUNCH_FROM = (from: string) => [{ basis: 'PUNCH' as const, from, at: `${from}T00:00:00Z` }];
const today = '2030-01-01';

describe('leaveAttendanceRate', () => {
  it('소정일 100일 중 79일 출근이면 passed=false', () => {
    const days = fill({}, '2025-01-01', '2025-01-21', ABSENT);
    const t = tallyAttendance({ ...EX, days }, '2025-01-01', '2025-04-11', today);
    expect(t.scheduledTotal).toBe(100);
    expect(t.workdays).toBe(100);
    expect(t.attended).toBe(79);
    expect(judgeRate(t)).toEqual({ passed: false });
  });

  it('80일이면 true(경계, 정수식)', () => {
    const days = fill({}, '2025-01-01', '2025-01-20', ABSENT);
    const t = tallyAttendance({ ...EX, days }, '2025-01-01', '2025-04-11', today);
    expect(t.attended).toBe(80);
    expect(judgeRate(t)).toEqual({ passed: true });
  });

  it('S=0 이면 NO_WORKDAYS 이고 개근도 아니다', () => {
    const days = fill({}, '2025-01-01', '2025-01-10', EXCLUDE);
    const t = tallyAttendance({ ...EX, days }, '2025-01-01', '2025-01-11', today);
    expect(t.workdays).toBe(0);
    expect(judgeRate(t)).toEqual({ passed: false, reason: 'NO_WORKDAYS' });
    expect(isPerfectMonth(t)).toBe(false);
  });

  it('PRESENT 휴가일은 PUNCH 에서 기록이 없어도 분자·분모 모두 산입', () => {
    const input: AttendanceInput = {
      days: { '2025-01-01': { scheduled: true, punched: true }, '2025-01-02': { scheduled: true, leave: 'PRESENT' } },
      basisHistory: PUNCH_FROM('2025-01-01'),
      firstPunchDate: '2025-01-01',
    };
    const t = tallyAttendance(input, '2025-01-01', '2025-01-03', '2025-12-31');
    expect(t.scheduledTotal).toBe(2);
    expect(t.attended).toBe(2);
    expect(t.absentDates).toEqual([]);
  });

  it('EXCLUDE 날은 분모에서 빠진다', () => {
    const t = tallyAttendance({ ...EX, days: { '2025-01-01': EXCLUDE } }, '2025-01-01', '2025-01-04', today);
    expect(t.scheduledTotal).toBe(3);
    expect(t.excluded).toBe(1);
    expect(t.workdays).toBe(2);
    expect(t.attended).toBe(2);
  });

  it('ABSENT 날은 EXCEPTION 에서도 결근', () => {
    const t = tallyAttendance({ ...EX, days: { '2025-01-02': ABSENT } }, '2025-01-01', '2025-01-04', today);
    expect(t.attended).toBe(2);
    expect(t.absentDates).toEqual(['2025-01-02']);
  });

  it('scheduled=false 인 날은 세지 않는다', () => {
    const t = tallyAttendance({ ...EX, days: { '2025-01-01': { scheduled: false } } }, '2025-01-01', '2025-01-04', today);
    expect(t.scheduledTotal).toBe(2);
    expect(t.workdays).toBe(2);
  });

  it('X>0 이고 A≥0.8·S_total 이면 전액', () => {
    const t = { scheduledTotal: 100, excluded: 10, workdays: 90, attended: 85, absentDates: [], projected: false, warnings: [] };
    expect(proportionalHours(120, t)).toBe(120);
  });

  it('X>0 이고 A<0.8·S_total 이면 ceil(full×S/S_total) 시간', () => {
    const t1 = { scheduledTotal: 100, excluded: 10, workdays: 90, attended: 75, absentDates: [], projected: false, warnings: [] };
    const t2 = { scheduledTotal: 365, excluded: 100, workdays: 265, attended: 265, absentDates: [], projected: false, warnings: [] };
    expect(proportionalHours(120, t1)).toBe(108);
    expect(proportionalHours(120, t2)).toBe(88);
  });

  it('EXCEPTION 은 기록이 없어도 출근', () => {
    const t = tallyAttendance(EX, '2025-01-01', '2025-01-11', today);
    expect(t.attended).toBe(10);
    expect(t.absentDates).toEqual([]);
  });

  it('PUNCH 는 기록이 없으면 결근', () => {
    const input: AttendanceInput = {
      days: { '2025-01-01': { scheduled: true, punched: true } },
      basisHistory: PUNCH_FROM('2025-01-01'),
      firstPunchDate: '2025-01-01',
    };
    const t = tallyAttendance(input, '2025-01-01', '2025-01-03', '2025-12-31');
    expect(t.attended).toBe(1);
    expect(t.workdays).toBe(2);
    expect(t.absentDates).toEqual(['2025-01-02']);
  });

  it('PUNCH 전환일 전 날짜는 EXCEPTION 으로 센다', () => {
    const input: AttendanceInput = {
      days: { '2025-01-01': { scheduled: true, punched: true }, '2025-01-03': { scheduled: true, punched: true } },
      basisHistory: PUNCH_FROM('2025-01-03'),
      firstPunchDate: '2025-01-01',
    };
    const t = tallyAttendance(input, '2025-01-01', '2025-01-05', '2025-12-31');
    expect(t.attended).toBe(3);
    expect(t.absentDates).toEqual(['2025-01-04']);
  });

  it('PUNCH 회사라도 직원 첫 기록일 전 날짜는 EXCEPTION', () => {
    const input: AttendanceInput = {
      days: { '2025-01-03': { scheduled: true, punched: true } },
      basisHistory: PUNCH_FROM('2025-01-01'),
      firstPunchDate: '2025-01-03',
    };
    const t = tallyAttendance(input, '2025-01-01', '2025-01-05', '2025-12-31');
    expect(t.attended).toBe(3);
    expect(t.absentDates).toEqual(['2025-01-04']);
  });

  it('기록 0건이면 UNVERIFIED 이고 전부 EXCEPTION', () => {
    const input: AttendanceInput = { days: {}, basisHistory: PUNCH_FROM('2025-01-01'), firstPunchDate: null };
    const t = tallyAttendance(input, '2025-01-01', '2025-01-05', '2025-12-31');
    expect(t.attended).toBe(4);
    expect(t.warnings).toEqual(['UNVERIFIED']);
  });

  it('같은 from 이 둘이면 at 이 늦은 항목을 쓴다', () => {
    const h = [
      { basis: 'PUNCH' as const, from: '2025-01-01', at: '2025-01-01T09:00:00Z' },
      { basis: 'EXCEPTION' as const, from: '2025-01-01', at: '2025-01-01T10:00:00Z' },
    ];
    expect(basisOn('2025-01-02', h)).toBe('EXCEPTION');
    expect(basisOn('2025-01-02', [...h].reverse())).toBe('EXCEPTION');
    expect(basisOn('2024-12-31', h)).toBe('EXCEPTION');
    expect(basisOn('2025-01-02', [h[0]])).toBe('PUNCH');
  });

  it('today 이후 소정일은 출근으로 가정(PROJECTED)', () => {
    const input: AttendanceInput = {
      days: { '2025-01-01': { scheduled: true, punched: true } },
      basisHistory: PUNCH_FROM('2025-01-01'),
      firstPunchDate: '2025-01-01',
    };
    const t = tallyAttendance(input, '2025-01-01', '2025-01-05', '2025-01-02');
    expect(t.attended).toBe(3);
    expect(t.absentDates).toEqual(['2025-01-02']);
    expect(t.projected).toBe(true);
  });

  it('today 뒤라도 ABSENT 휴가는 결근', () => {
    const t = tallyAttendance({ ...EX, days: { '2025-01-03': ABSENT } }, '2025-01-01', '2025-01-05', '2025-01-01');
    expect(t.attended).toBe(3);
    expect(t.absentDates).toEqual(['2025-01-03']);
    expect(t.projected).toBe(true);
  });

  it('기간 마지막 날이 today 이하면 projected=false', () => {
    const t = tallyAttendance(EX, '2025-01-01', '2025-01-05', '2025-01-04');
    expect(t.projected).toBe(false);
  });

  it('결근 1일이면 해당 월 미개근', () => {
    const t = tallyAttendance({ ...EX, days: { '2025-02-10': ABSENT } }, '2025-02-01', '2025-03-01', today);
    expect(isPerfectMonth(t)).toBe(false);
  });

  it('그 달 전부가 EXCLUDE 면 미개근', () => {
    const days = fill({}, '2025-02-01', '2025-02-28', EXCLUDE);
    const t = tallyAttendance({ ...EX, days }, '2025-02-01', '2025-03-01', today);
    expect(isPerfectMonth(t)).toBe(false);
  });

  it('일부만 EXCLUDE 인 달은 나머지를 개근하면 개근', () => {
    const days = fill({}, '2025-02-01', '2025-02-14', EXCLUDE);
    const t = tallyAttendance({ ...EX, days }, '2025-02-01', '2025-03-01', today);
    expect(isPerfectMonth(t)).toBe(true);
  });
});
