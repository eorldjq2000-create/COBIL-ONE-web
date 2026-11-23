import { describe, expect, it } from 'vitest';
import type { GrantJudgement } from '@/lib/hr/leaveAttendanceGrants';
import type { AttendanceTally } from '@/lib/hr/leaveAttendanceRate';
import type { LeaveGrant } from '@/lib/hr/leaveEntitlement';
import type { AttendanceFlag } from './attendanceInput';
import { employeeJudgements } from './grants';
import { holdUntilClosed, judgementMonths, type PendingLeave, SNAPSHOT_COLS, type SnapshotRow, snapshotRow, snapshotValues } from './snapshot';

const SRC: LeaveGrant = { bucket: 'MONTHLY', days: 1, grantDate: '2025-04-15', expireDate: '2026-03-14', basis: 'MONTHLY_ACCRUAL' };
const ANN: LeaveGrant = { bucket: 'ANNUAL', days: 15, grantDate: '2026-03-15', expireDate: '2027-03-14', basis: 'ANNIVERSARY' };
const TALLY: AttendanceTally = { scheduledTotal: 21, excluded: 1, workdays: 20, attended: 20, absentDates: [], projected: false, warnings: [] };
const judged = (o: Partial<GrantJudgement> = {}): GrantJudgement => ({
  source: SRC, grant: SRC, judged: true, periodStart: '2025-03-15', tally: TALLY, perfectMonths: 1, reason: null, ...o,
});
const row = (j: GrantJudgement, today = '2025-04-16', flags: AttendanceFlag[] = [], pending: PendingLeave[] = []) =>
  snapshotRow(j, today, '2025-01-01', flags, pending);
const pend = (starts_on: string, ends_on = starts_on): PendingLeave => ({ starts_on, ends_on });
const st = (r: SnapshotRow) => [r.status, r.flags];

describe('snapshotRow — 판정 결과를 스냅샷 행으로(PGR161)', () => {
  it('부여일 다음 날부터 FINAL, DATA_ERROR·HOLIDAYS_UNAVAILABLE 이 있으면 PROVISIONAL, 그 밖의 경고는 확정을 막지 않는다', () => {
    expect(row(judged()).status).toBe('FINAL');
    expect(row(judged(), '2025-04-15').status).toBe('PROVISIONAL');
    expect(st(row(judged(), '2025-04-16', ['DATA_ERROR']))).toEqual(['PROVISIONAL', ['DATA_ERROR']]);
    expect(row(judged(), '2025-04-16', ['HOLIDAYS_UNAVAILABLE']).status).toBe('PROVISIONAL');
    expect(st(row(judged(), '2025-04-16', ['UNMAPPED_LEAVE_TYPE']))).toEqual(['FINAL', ['UNMAPPED_LEAVE_TYPE']]);
    expect(st(row(judged({ tally: { ...TALLY, warnings: ['UNVERIFIED'] } })))).toEqual(['FINAL', ['UNVERIFIED']]);
  });

  it('판정 기간(periodStart 이상, 부여일 미만)과 겹치는 승인 대기 휴가가 있으면 PENDING_LEAVE 로 보류한다', () => {
    expect(row(judged(), '2025-04-16', [], [pend('2025-03-14')]).flags).toEqual([]);
    expect(st(row(judged(), '2025-04-16', [], [pend('2025-03-14', '2025-03-15')]))).toEqual(['PROVISIONAL', ['PENDING_LEAVE']]);
    expect(row(judged(), '2025-04-16', [], [pend('2025-04-15', '2025-04-20')]).flags).toEqual([]);
    expect(row(judged(), '2025-04-16', [], [pend('2025-04-14')]).flags).toEqual(['PENDING_LEAVE']);
  });

  it('판정 밖 부여는 경고·대기 휴가와 상관없이 바로 FINAL 이고 판정 열은 비운다', () => {
    const unjudged: GrantJudgement = { source: SRC, grant: SRC, judged: false, periodStart: null, tally: null, perfectMonths: null, reason: null };
    expect(snapshotRow(unjudged, '2025-04-15', '2025-05-01', ['DATA_ERROR'], [pend('2025-04-01')])).toEqual({
      basis: 'MONTHLY_ACCRUAL', grant_date: '2025-04-15', expire_date: '2026-03-14', granted_hours: 8, status: 'FINAL',
      reason: null, period_start: null, scheduled_days: null, excluded_days: null, attended_days: null, perfect_months: null,
      absent_dates: [], flags: [], effective_from: '2025-05-01',
    });
  });

  it('0 부여는 0시간과 사유를, 80% 미만 월 개근은 LOW_ATTENDANCE_MONTHLY 시간을, 비례는 줄어든 시간을 남긴다', () => {
    const zero = row(judged({ grant: null, perfectMonths: 0, reason: 'MONTH_NOT_PERFECT',
      tally: { ...TALLY, attended: 19, absentDates: ['2025-04-02'] } }));
    expect([zero.basis, zero.granted_hours, zero.reason, zero.attended_days, zero.absent_dates])
      .toEqual(['MONTHLY_ACCRUAL', 0, 'MONTH_NOT_PERFECT', 19, ['2025-04-02']]);
    const low = row(judged({ source: ANN, grant: { ...ANN, days: 2, basis: 'LOW_ATTENDANCE_MONTHLY' }, perfectMonths: 2 }), '2026-03-16');
    expect([low.basis, low.granted_hours, low.grant_date, low.perfect_months]).toEqual(['LOW_ATTENDANCE_MONTHLY', 16, '2026-03-15', 2]);
    const prop = row(judged({ source: ANN, grant: { ...ANN, days: 11, hours: 88 }, perfectMonths: null }), '2026-03-16');
    expect([prop.basis, prop.granted_hours, prop.status]).toEqual(['ANNIVERSARY', 88, 'FINAL']);
  });

  it('경고는 합쳐 한 번씩 정렬하고, snapshotValues 는 accrual.ts COLS 순서의 14개다', () => {
    const r = row(judged({ tally: { ...TALLY, warnings: ['UNVERIFIED'] } }), '2025-04-16', ['UNMAPPED_LEAVE_TYPE', 'DATA_ERROR'], [pend('2025-04-01')]);
    expect(r.flags).toEqual(['DATA_ERROR', 'PENDING_LEAVE', 'UNMAPPED_LEAVE_TYPE', 'UNVERIFIED']);
    expect(snapshotValues(r)).toEqual(['MONTHLY_ACCRUAL', '2025-04-15', '2026-03-14', 8, 'PROVISIONAL', null, '2025-03-15', 21, 1, 20, 1, [],
      ['DATA_ERROR', 'PENDING_LEAVE', 'UNMAPPED_LEAVE_TYPE', 'UNVERIFIED'], '2025-01-01']);
    expect(row(judged(), '2025-04-16', ['DATA_ERROR', 'DATA_ERROR']).flags).toEqual(['DATA_ERROR']);
  });

  it('employeeJudgements 는 employeeGrants 와 같은 부여를 마지막 재직일로 거른다', () => {
    const list = employeeJudgements({ hired_on: '2025-03-15', last_day: '2025-05-01' }, 'HIRE_DATE', '2025-06-20',
      { input: { days: {}, basisHistory: [], firstPunchDate: null }, today: '2025-06-20', effectiveFrom: '2025-01-01' });
    expect(list.map((j) => [j.source.grantDate, j.judged])).toEqual([['2025-04-15', true]]);
  });
});


describe('PGR169 마감 전에는 확정하지 않는다(완성점검 M3)', () => {
  const row = (o: Partial<SnapshotRow> = {}): SnapshotRow => ({ basis: 'MONTHLY_ACCRUAL', grant_date: '2025-04-15', expire_date: '2026-04-14',
    granted_hours: 8, status: 'FINAL', reason: null, period_start: '2025-03-15', scheduled_days: 21, excluded_days: 0, attended_days: 21,
    perfect_months: null, absent_dates: [], flags: [], effective_from: '2000-01-01', ...o });
  it('판정 기간 달은 시작 달부터 부여일 전날 달까지', () => {
    expect(judgementMonths('2025-03-15', '2025-04-15')).toEqual(['2025-03', '2025-04']);
    expect(judgementMonths('2024-12-01', '2025-01-01')).toEqual(['2024-12']);
    expect(judgementMonths('2024-03-15', '2025-03-15')).toHaveLength(13);
  });
  it('마감 월이 없는 회사는 그대로, 판정 기간 달이 다 마감됐으면 그대로, 하나라도 비면 PROVISIONAL', () => {
    expect(holdUntilClosed(row(), true, new Set())).toEqual(row());
    expect(holdUntilClosed(row(), true, new Set(['2025-03', '2025-04']))).toEqual(row());
    expect(holdUntilClosed(row(), true, new Set(['2025-03']))).toEqual(row({ status: 'PROVISIONAL' }));
    expect(holdUntilClosed(row(), true, new Set(['2025-04', '2025-05']))).toEqual(row({ status: 'PROVISIONAL' }));
  });
  it('판정 밖 부여·이미 PROVISIONAL·판정 기간 없음은 건드리지 않는다', () => {
    const open = new Set(['2025-01']);
    expect(holdUntilClosed(row(), false, open)).toEqual(row());
    expect(holdUntilClosed(row({ status: 'PROVISIONAL' }), true, open)).toEqual(row({ status: 'PROVISIONAL' }));
    expect(holdUntilClosed(row({ period_start: null }), true, open)).toEqual(row({ period_start: null }));
  });
});

describe('PGR172 스냅샷 열 이름과 값 순서는 한 곳(완성점검 M16)', () => {
  it('SNAPSHOT_COLS 는 0074 열 14개를 snapshotValues 와 같은 순서로 적는다', () => {
    expect(SNAPSHOT_COLS).toBe('basis, grant_date, expire_date, granted_hours, status, reason, period_start, scheduled_days, '
      + 'excluded_days, attended_days, perfect_months, absent_dates, flags, effective_from');
  });
});
