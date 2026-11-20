---
intent: "PGR160-LA3: 연차 출근율 80% 판정 조각 ③(설계 leave-attendance-80 SPEC §3·§4·§9·§13 ③ PG) — 부여마다 판정 결과(judgeLeaveGrants·isJudgedGrant)를 내보내고, PG 근태 원천(근무 배정·승인 휴가·출퇴근·공휴일)을 판정 입력으로 바꾸는 어댑터 src/server/hr/leave/attendanceInput.ts 를 만들고, readLeaveBalance 는 시행일 당일·이후 부여가 있을 때만 근태를 읽어 판정한다. 시행일 상수(leaveAttendanceRate.ts:7 '9999-12-31')는 그대로라 운영 동작은 지금과 같다. ④(PGR161-LA4)는 이 계약 병합 뒤"
risk: high
owns:
  - src/lib/hr/leaveAttendanceGrants.ts
  - src/lib/hr/leaveAttendanceGrants.judge.test.ts
  - src/server/hr/leave/attendanceInput.ts
  - src/server/hr/leave/attendanceInput.test.ts
  - src/server/hr/leave/grants.ts
  - src/server/hr/leave/balance.ts
  - tests/pg/pg_leave_attendance_input.test.ts
  - REPORT_PGR160-LA3.md
owns_source: "클로드 확인(A:/lanes/pgr35-all fffadaaf, 11-21 — G1·G2(PGR158·FIX1·PGR159)·PGR162 병합 뒤). 판정: leaveAttendanceGrants.ts:40-104 resolveGrant·:106-124 computeLeaveGrantsWithAttendance 의 계산을 judgeOne·judgeLeaveGrants 로 옮긴다(결과 같음, 기존 시험 13개 그대로). 집계 leaveAttendanceRate.ts:7 상수·:48-97 tallyAttendance·:99-112 judgeRate·isPerfectMonth·proportionalHours, 부여 leaveEntitlement.ts:91-171·:174-176, 휴가 분류 leaveTypes.ts:94-98 attendanceOfLeaveType, 평일 달력 leaveTypes.ts:104-123 countWorkingDays. 출퇴근 묶기 calcEvents.ts:5-30 effectiveEvents·:34-49 clockInDate·:51-63 groupWorkDays, calcTime.ts:21-28 timestamp, types.ts:1-14. 읽기 SQL 은 load.ts:19-46 에서 FOR UPDATE 를 뺀 한 직원 사본(:47 toISOString 은 옮기지 않음), 색인 0015_attendance.sql:12. 공휴일 koreanHolidays.ts:45(키가 없으면 success false, 반환형 :9-14 holidays 필수). 설정 settings.ts:75-91 basis_history, 회사 전체 보기 employees.ts:65-74. 잔여 balance.ts:33-148 의 호출부 src/app/api/v2/hr/leave-balance/route.ts:17·src/app/api/v2/hr/me/leave-balance/route.ts:18·requestRules.ts:44(전부 인자 5개, 그대로). employeeGrants grants.ts:19-22 의 호출부 balance.ts:82·accrual.ts:62·adjust.ts:37·grants.test.ts·pg_leave_accrual_cron.test.ts:91(전부 인자 3개, 그대로). 시험 준비 pg_leave_accrual_fixture.ts:17-19 inRequest·:28-40 seedLeaveEmployee(:34 회사를 주면 지점 null)·:66-68 seedLegacyPolicy, 배정·근태·휴가 행 모양 pgr5_attendance_fixture.ts:79-97"
tests_checked:
  - "src/lib/hr/leaveAttendanceGrants.test.ts — 기존 13개 시험은 computeLeaveGrantsWithAttendance 결과가 같아야 한다(고치지 않음, verify 에 넣음)"
  - "src/server/hr/leave/grants.test.ts — employeeGrants 를 인자 3개로 부른다. 4번째 인자는 선택이라 그대로(고치지 않음, verify 에 넣음)"
  - "tests/pg/pg_leave_balance.test.ts:31·pg_leave_request_rules.test.ts:47·pg_leave_self_requests.test.ts:73 — readLeaveBalance 를 인자 5개로 부른다. 기본 시행일이라 근태를 읽지 않고 결과가 같다(verify 에 넣음, 고치지 않음)"
  - "tests/pg/pg_leave_read.test.ts·pg_leave_cancel_lock_order.test.ts·pg_leave_settings_adjust.test.ts — 연차 원장·신청·조정 경로 회귀(verify 에 넣음, 고치지 않음). adjust.ts:37 은 employeeGrants·leaveWindows 를 인자 그대로 부른다"
  - "tests/pg/pg_leave_accrual_cron.test.ts:5 — employeeGrants 를 import 한다. 이 계약은 accrual.ts 를 건드리지 않아 그대로(verify 에 넣음)"
  - "src/server/resources/domains/hr_approval_hr2.hooks.test.ts — hr_approval_hr2 → requestRules → balance 를 import 한다. 새 import(attendanceInput·koreanHolidays·calcEvents)는 불러올 때 부작용이 없다(koreanHolidays.ts:69 키는 함수 안에서만 읽음, verify 에 넣음)"
  - "src/app/api/hr/leave/balance/route.test.ts·scripts/harness/portal-auth-points.mjs·src/components/staff/JoinDateField.tsx — 옛 Firestore 경로 문자열만 맞는다(확인만)"
  - "plan-lint 의 기본 이름(grants·balance·attendanceInput·leaveAttendanceGrants) 일치 시험은 위 목록으로 확인했다(정보)"
verify: npx vitest run src/lib/hr/leaveAttendanceGrants.judge.test.ts src/server/hr/leave/attendanceInput.test.ts src/lib/hr/leaveAttendanceGrants.test.ts src/lib/hr/leaveAttendanceRate.test.ts src/lib/hr/leaveEntitlement.test.ts src/lib/hr/leaveTypes.test.ts src/lib/hr/leaveTypes.attendance.test.ts src/server/hr/leave/grants.test.ts src/lib/holidays/koreanHolidays.test.ts src/server/engines/attendance/__tests__/calc.test.ts src/server/resources/domains/hr_approval_hr2.hooks.test.ts && npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_attendance_input.test.ts tests/pg/pg_leave_read.test.ts tests/pg/pg_leave_accrual_schema.test.ts tests/pg/pg_leave_balance.test.ts tests/pg/pg_leave_settings_adjust.test.ts tests/pg/pg_leave_accrual_cron.test.ts tests/pg/pg_leave_request_rules.test.ts tests/pg/pg_leave_self_requests.test.ts tests/pg/pg_leave_cancel_lock_order.test.ts && npx tsc --noEmit -p tsconfig.json && npx tsc --noEmit -p tsconfig.strict.json && npm run check-i18n && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && node scripts/harness/kst-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR160-LA3 — 연차 출근율 판정 연결(판정 결과·근태 입력 어댑터·잔여 조회)

설계: A:/lanes/_drafts/design/leave-attendance-80/SPEC.md §3(입력 출처)·§4(휴가 분류)·§7(자료 오류)·§9(판정 스냅샷의 입력)·§13 ③ PG, A:/lanes/_drafts/design/pg-leave-accrual/SPEC.md §0·§10-1. 사장님 채택: 경로 (가) PG v2, §12 Q1~Q6 추천안("추천안대로 가자").
순서: 이 계약(③) → 병합 → PGR161-LA4(④ 판정 스냅샷, ③ 이 들어간 레인에서 디스패치) → 시행일 상수 계약(사장님이 날짜를 정한 뒤) → H. ③ 만 병합된 상태에서는 시행일 상수를 바꾸지 않는다(accrual.ts:62 가 아직 판정 없이 부여한다).
i18n: 해당 없음(화면 문구를 만들지 않는다).

## 할 일

### §1 실패하는 시험 먼저 — 새 파일 세 개

아래 세 파일을 그대로 만든다. §2~§5 전에는 judgeLeaveGrants·isJudgedGrant·attendanceInput 모듈·readLeaveBalance 의 6번째 인자가 없어 세 파일 모두 빨갛다. 다음 두 명령을 한 번씩 돌려 실패 수를 REPORT ①에 적는다: `npx vitest run src/lib/hr/leaveAttendanceGrants.judge.test.ts src/server/hr/leave/attendanceInput.test.ts`, `npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_attendance_input.test.ts`.

#### 1-1 새 파일 src/lib/hr/leaveAttendanceGrants.judge.test.ts

```ts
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
```

#### 1-2 새 파일 src/server/hr/leave/attendanceInput.test.ts

날짜 메모: 2025-04-28 월요일, 05-01 목요일(근로자의 날), 05-03·05-04 주말, 05-05 공휴일(가짜 목록). 범위 끝 05-06 은 넣지 않는다.

```ts
import { describe, expect, it } from 'vitest';
import type { AttendanceEvent } from '@/server/engines/attendance/types';
import { attendanceRange, buildAttendance, calendarYears, type AttendanceRows, type EmployeeAttendance, type LeaveSpan, type ShiftDay } from './attendanceInput';

const RANGE = { from: '2025-04-28', to: '2025-05-06' };
const DATES = ['2025-04-28', '2025-04-29', '2025-04-30', '2025-05-01', '2025-05-02', '2025-05-03', '2025-05-04', '2025-05-05'];
const HISTORY = [{ basis: 'PUNCH' as const, from: '2020-01-01', at: '2020-01-01T00:00:00.000Z' }];
const rows = (o: Partial<AttendanceRows> = {}): AttendanceRows => ({
  span: null, shifts: [], leaves: [], events: null, firstEvent: null, holidays: new Set(['2025-05-05']), ...o,
});
const shift = (work_date: string, o: Partial<ShiftDay> = {}): ShiftDay => ({
  work_date, start_time: '09:00:00', end_time: '18:00:00', break_minutes: 60, is_holiday: false, ...o,
});
const leave = (starts_on: string, ends_on: string, code: string, accrual: string | null = null): LeaveSpan => ({ starts_on, ends_on, code, accrual });
const ev = (id: string, event_type: string, occurred_at: string, correction_of_id: string | null = null): AttendanceEvent =>
  ({ id, event_type, occurred_at, correction_of_id, cancelled_at: null });
const build = (o: Partial<AttendanceRows> = {}) => buildAttendance(RANGE, HISTORY, rows(o));
const col = (r: EmployeeAttendance, k: 'scheduled' | 'leave') => DATES.map((d) => r.input.days[d][k]);
const punchedDates = (r: EmployeeAttendance) => DATES.filter((d) => r.input.days[d].punched);

describe('buildAttendance — PG 근태 행을 판정 입력으로(PGR160)', () => {
  it('배정이 없으면 월~금 − 공휴일 − 5월 1일이 소정일이고 범위 끝 날짜는 넣지 않는다', () => {
    const r = build();
    expect(Object.keys(r.input.days)).toEqual(DATES);
    expect(col(r, 'scheduled')).toEqual([true, true, true, false, true, false, false, false]);
    expect(r.flags).toEqual([]);
    expect(r.input.basisHistory).toBe(HISTORY);
  });

  it('배정 기간 안은 휴일 아닌 배정일(일요일 제외)만, 밖은 평일 규칙으로 소정일을 정한다', () => {
    const r = build({
      span: { first: '2025-04-29', last: '2025-05-04' },
      shifts: [
        shift('2025-04-29'),
        shift('2025-04-30', { start_time: null, end_time: null, break_minutes: null }),
        shift('2025-05-01'),
        shift('2025-05-02', { is_holiday: true }),
        shift('2025-05-04'),
      ],
    });
    expect(col(r, 'scheduled')).toEqual([true, true, true, true, false, false, false, false]);
  });

  it('휴가가 겹치면 출근·제외·결근 순으로 앞선 것을 쓰고, 법정 정책은 출근, 모르는 코드는 출근 + 경고다', () => {
    const r = build({
      leaves: [
        leave('2025-04-27', '2025-04-28', 'SICK_UNPAID'),
        leave('2025-04-29', '2025-04-29', 'SICK_UNPAID'),
        leave('2025-04-29', '2025-04-29', 'UNPAID_LEAVE_OF_ABSENCE'),
        leave('2025-04-30', '2025-04-30', 'SICK_PAID'),
        leave('2025-04-30', '2025-04-30', 'UNPAID_LEAVE_OF_ABSENCE'),
        leave('2025-05-02', '2025-05-02', 'STATUTORY_ANNUAL', 'STATUTORY_ANNUAL'),
        leave('2025-05-05', '2025-05-09', 'LEGACY_X'),
      ],
    });
    expect(col(r, 'leave')).toEqual(['ABSENT', 'EXCLUDE', 'PRESENT', null, 'PRESENT', null, null, 'PRESENT']);
    expect(r.flags).toEqual(['UNMAPPED_LEAVE_TYPE']);
    expect(Object.keys(r.input.days)).toEqual(DATES);
    expect(build({ leaves: [leave('2025-05-02', '2025-05-02', 'STATUTORY_ANNUAL', 'STATUTORY_ANNUAL')] }).flags).toEqual([]);
  });

  it('출퇴근은 배정 야간 근무와 06:00 규칙으로 근무일에 묶는다', () => {
    const r = build({
      shifts: [shift('2025-04-29', { start_time: '22:00:00', end_time: '08:00:00' })],
      events: [
        ev('e1', 'CLOCK_IN', '2025-04-28T00:00:00.000Z'), ev('e2', 'CLOCK_OUT', '2025-04-28T09:00:00.000Z'),
        ev('e3', 'CLOCK_IN', '2025-04-29T22:00:00.000Z'), ev('e4', 'CLOCK_OUT', '2025-04-29T23:30:00.000Z'),
        ev('e5', 'CLOCK_IN', '2025-05-01T20:30:00.000Z'),
      ],
      firstEvent: '2025-04-28',
    });
    expect(punchedDates(r)).toEqual(['2025-04-28', '2025-04-29', '2025-05-01']);
    expect([r.input.firstPunchDate, r.flags]).toEqual(['2025-04-28', []]);
  });

  it('정정 사슬·중복 오류는 DATA_ERROR 로 바꾸고 첫 출근일을 비운다. 시각 형식 오류는 그대로 던진다', () => {
    const broken = build({ events: [ev('c1', 'CORRECTION', '2025-04-28T00:00:00.000Z', 'missing')], firstEvent: '2025-04-28' });
    expect([broken.flags, broken.input.firstPunchDate, punchedDates(broken)]).toEqual([['DATA_ERROR'], null, []]);
    const dup = build({ events: [ev('d1', 'CLOCK_IN', '2025-04-28T00:00:00.000Z'), ev('d1', 'CLOCK_OUT', '2025-04-28T09:00:00.000Z')] });
    expect(dup.flags).toEqual(['DATA_ERROR']);
    expect(() => build({ events: [ev('b1', 'CLOCK_IN', 'bad')] })).toThrow('INVALID_EVENT_TIME');
  });

  it('공휴일 조회 실패는 HOLIDAYS_UNAVAILABLE 이고 평일 달력만 쓴다. 경고는 한 번씩 정렬해 단다', () => {
    const r = build({ holidays: null });
    expect(r.flags).toEqual(['HOLIDAYS_UNAVAILABLE']);
    expect([r.input.days['2025-05-05'].scheduled, r.input.days['2025-05-01'].scheduled]).toEqual([true, false]);
    const all = build({
      holidays: null,
      leaves: [leave('2025-04-28', '2025-04-28', 'LEGACY_X'), leave('2025-04-29', '2025-04-29', 'LEGACY_Y')],
      events: [ev('c1', 'CORRECTION', '2025-04-28T00:00:00.000Z', 'missing')],
    });
    expect(all.flags).toEqual(['DATA_ERROR', 'HOLIDAYS_UNAVAILABLE', 'UNMAPPED_LEAVE_TYPE']);
  });

  it('공휴일을 물을 해는 배정 기간 밖 날짜가 있는 해뿐이고, 읽기 범위는 asOf 26개월 전부터다', () => {
    const range = { from: '2024-12-30', to: '2025-01-02' };
    expect(calendarYears(range, null)).toEqual([2024, 2025]);
    expect(calendarYears(range, { first: '2024-12-01', last: '2024-12-31' })).toEqual([2025]);
    expect(calendarYears(range, { first: '2024-12-01', last: '2025-01-31' })).toEqual([]);
    expect(attendanceRange('2025-06-20')).toEqual({ from: '2023-04-20', to: '2025-06-20' });
  });
});
```

#### 1-3 새 파일 tests/pg/pg_leave_attendance_input.test.ts

시험 순서를 바꾸지 않는다(1번 시험이 fetcher 호출을 센다). 날짜 메모: 입사 2025-03-15(토요일), 월차 부여일 04-15·05-15·06-15, AS_OF 2025-06-20 이면 월차 3개(각 8시간)가 모두 유효하다. 2025-05-12 월요일, 05-10·05-11 주말. 판정을 켜는 것은 readLeaveBalance 의 6번째 인자 opts.effectiveFrom 으로만 한다.

```ts
import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { BasisHistoryEntry } from '../../src/lib/hr/leaveAttendanceRate';
import { readEmployeeAttendance } from '../../src/server/hr/leave/attendanceInput';
import { readLeaveBalance } from '../../src/server/hr/leave/balance';
import { withCompanyWide } from '../../src/server/hr/leave/employees';
import { ATTENDANCE_BASIS_KEY, LEAVE_ACCRUAL_KEY } from '../../src/server/hr/leave/settings';
import {
  createLeaveEnv, destroyLeaveEnv, inRequest, seedBranch, seedLeaveEmployee, seedLegacyPolicy, seedSetting,
  seedStatutoryPolicies, type LeaveEnv, type RequestAs,
} from './fixtures/pg_leave_accrual_fixture';

const ON = '2000-01-01';
const AS_OF = '2025-06-20';
const HIRED = '2025-03-15';
const PUNCH: BasisHistoryEntry[] = [{ basis: 'PUNCH', from: '2020-01-01', at: '2020-01-01T00:00:00.000Z' }];
const fetcher = vi.fn(async (y: number) => ({
  success: true,
  holidays: [`${y}-01-01`, ...(y === 2025 ? ['2025-05-05', '2025-05-06', '2025-06-06'] : [])].map((date) => ({ date, isHoliday: true })),
}));

describe('PGR160 연차 판정 근태 입력(시행일 상수 그대로)', () => {
  let env: LeaveEnv;
  let branch2: string;
  let pol: { annual: string; monthly: string };
  let sick: string;
  let unpaid: string;
  const uuid = () => crypto.randomUUID();
  const asB = (): RequestAs => ({ companyId: env.seed.companyBId, user_id: env.seed.userBId });
  const policy = async (companyId: string, code: string) => {
    const id = uuid();
    await env.admin.query(`INSERT INTO app.leave_policy (id, company_id, code, name, accrual_rule, valid_from)
      VALUES ($1, $2, $3, $3, '{}', '2020-01-01')`, [id, companyId, code]);
    return id;
  };
  const leave = (employeeId: string, policyId: string, on: string, branchId = env.seed.branchAId) =>
    env.admin.query(`INSERT INTO app.leave_request (id, company_id, branch_id, document_no, employee_id, leave_policy_id,
      starts_on, ends_on, units, status) VALUES ($1, $2, $3, $4, $5, $6, $7, $7, 8, 'APPROVED')`,
    [uuid(), env.seed.companyAId, branchId, `LR-${uuid()}`, employeeId, policyId, on]);
  const event = (companyId: string, employeeId: string, type: string, at: string, correctionOf: string | null = null) =>
    env.admin.query(`INSERT INTO app.attendance_event (company_id, branch_id, employee_id, event_type, occurred_at, source,
      correction_of_id, idempotency_key) VALUES ($1, $2, $3, $4, $5, 'FIXTURE', $6, $7)`,
    [companyId, companyId === env.seed.companyAId ? env.seed.branchAId : null, employeeId, type, at, correctionOf, uuid()]);
  const balance = (employeeId: string, o: { eff?: string; as?: RequestAs } = {}) =>
    inRequest(env, (c) => readLeaveBalance(c, o.as?.companyId ?? env.seed.companyAId, employeeId, AS_OF, AS_OF,
      { effectiveFrom: o.eff, holidays: fetcher }), o.as);
  const direct = (companyId: string, employeeId: string, from: string, to: string, history = PUNCH, as?: RequestAs) =>
    inRequest(env, (c) => withCompanyWide(c, () => readEmployeeAttendance(c, companyId, employeeId, { from, to }, history, fetcher)), as);

  beforeAll(async () => {
    env = await createLeaveEnv();
    branch2 = await seedBranch(env, 'BR_LA2');
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'HIRE_DATE' }, '2020-01-01T00:00:00Z');
    pol = await seedStatutoryPolicies(env);
    sick = await policy(env.seed.companyAId, 'SICK_UNPAID');
    unpaid = await policy(env.seed.companyAId, 'UNPAID_LEAVE_OF_ABSENCE');
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'HIRE_DATE' }, '2020-01-01T00:00:00Z', { companyId: env.seed.companyBId });
    await seedSetting(env, ATTENDANCE_BASIS_KEY, { basis: 'PUNCH' }, '2020-01-01T00:00:00Z', { companyId: env.seed.companyBId });
    await seedStatutoryPolicies(env, env.seed.companyBId);
  });
  afterAll(async () => { await destroyLeaveEnv(env); });

  it('기본(시행일 상수)은 근태를 읽지 않고, 켜면 다른 지점 휴가까지 회사 전체에서 읽어 판정한다', async () => {
    const e = await seedLeaveEmployee(env, { hiredOn: HIRED });
    await leave(e, sick, '2025-04-02', branch2);
    fetcher.mockClear();
    expect((await balance(e)).monthly?.allocated_hours).toBe(24);
    expect(fetcher).not.toHaveBeenCalled();
    const on = await balance(e, { eff: ON, as: { branchId: env.seed.branchAId } });
    expect(on.monthly).toMatchObject({ allocated_hours: 16, period_start: HIRED, period_end: '2026-03-14' });
    expect(on.grants.map((g) => [g.grant_date, g.status])).toEqual([['2025-05-15', 'PROJECTED'], ['2025-06-15', 'PROJECTED']]);
    expect(on.mismatch).toBe(false);
    expect(fetcher.mock.calls.map((c) => c[0])).toEqual([2023, 2024, 2025]);
  });

  it('예외 기준 직접 읽기: 법정 정책 휴가는 출근, 모르는 코드는 출근 + 경고, 결근형과 제외형이 겹치면 제외, 출퇴근은 읽지 않는다', async () => {
    const e = await seedLeaveEmployee(env, { hiredOn: HIRED });
    await leave(e, pol.annual, '2025-05-07');
    await leave(e, await seedLegacyPolicy(env), '2025-05-08');
    await leave(e, sick, '2025-05-09');
    await leave(e, unpaid, '2025-05-09');
    await event(env.seed.companyAId, e, 'CLOCK_IN', '2025-05-12T09:00:00+09:00');
    const r = await direct(env.seed.companyAId, e, '2025-05-07', '2025-05-13', []);
    expect(r.input.days).toEqual({
      '2025-05-07': { scheduled: true, punched: false, leave: 'PRESENT' },
      '2025-05-08': { scheduled: true, punched: false, leave: 'PRESENT' },
      '2025-05-09': { scheduled: true, punched: false, leave: 'EXCLUDE' },
      '2025-05-10': { scheduled: false, punched: false, leave: null },
      '2025-05-11': { scheduled: false, punched: false, leave: null },
      '2025-05-12': { scheduled: true, punched: false, leave: null },
    });
    expect([r.input.firstPunchDate, r.flags]).toEqual([null, ['UNMAPPED_LEAVE_TYPE']]);
  });

  it('출퇴근 기준 회사는 출퇴근을 읽어 근무일을 정하고, 첫 기록 전 날은 출근으로 본다', async () => {
    const e = await seedLeaveEmployee(env, { hiredOn: HIRED, companyId: env.seed.companyBId });
    await event(env.seed.companyBId, e, 'CLOCK_IN', '2025-05-12T09:00:00+09:00');
    await event(env.seed.companyBId, e, 'CLOCK_OUT', '2025-05-12T18:00:00+09:00');
    expect((await balance(e, { eff: ON, as: asB() })).monthly?.allocated_hours).toBe(8);
    const r = await direct(env.seed.companyBId, e, '2025-05-12', '2025-05-14', PUNCH, asB());
    expect([r.input.firstPunchDate, r.input.days['2025-05-12'].punched, r.input.days['2025-05-13'].punched, r.flags])
      .toEqual(['2025-05-12', true, false, []]);
  });

  it('정정 사슬이 끊기면 DATA_ERROR 이고 모두 출근으로 본다', async () => {
    const e = await seedLeaveEmployee(env, { hiredOn: HIRED, companyId: env.seed.companyBId });
    await event(env.seed.companyBId, e, 'CORRECTION', '2025-05-12T09:00:00+09:00', crypto.randomUUID());
    const r = await direct(env.seed.companyBId, e, '2025-05-12', '2025-05-14', PUNCH, asB());
    expect([r.flags, r.input.firstPunchDate]).toEqual([['DATA_ERROR'], null]);
    expect((await balance(e, { eff: ON, as: asB() })).monthly?.allocated_hours).toBe(24);
  });

  it('근무 배정이 있는 기간은 배정일만 소정일이다 — 배정 없는 평일 병가는 결근이 아니다', async () => {
    const e = await seedLeaveEmployee(env, { hiredOn: HIRED });
    const pattern = uuid();
    await env.admin.query(`INSERT INTO app.shift_pattern (id, company_id, code, name, start_time, end_time, break_minutes)
      VALUES ($1, $2, $3, '판정 시험', '09:00', '18:00', 60)`, [pattern, env.seed.companyAId, `LA2-${pattern}`]);
    for (const day of ['2025-04-01', '2025-04-10']) {
      await env.admin.query(`INSERT INTO app.shift_assignment (id, company_id, branch_id, employee_id, shift_pattern_id, work_date)
        VALUES ($1, $2, $3, $4, $5, $6)`, [uuid(), env.seed.companyAId, env.seed.branchAId, e, pattern, day]);
    }
    await leave(e, sick, '2025-04-03');
    expect((await balance(e, { eff: ON })).monthly?.allocated_hours).toBe(24);
    await leave(e, sick, '2025-04-10');
    expect((await balance(e, { eff: ON })).monthly?.allocated_hours).toBe(16);
  });
});
```

### §2 src/lib/hr/leaveAttendanceGrants.ts — 파일 전체를 아래로 바꾼다

- resolveGrant(:40-104)의 계산을 judgeOne 으로 옮기고, 부여마다 판정 근거(GrantJudgement)를 돌려주는 judgeLeaveGrants 를 내보낸다. 판정은 grantDate·expireDate 를 바꾸지 않으므로 asOf 로 거른 뒤 판정해도 결과가 같다.
- computeLeaveGrantsWithAttendance 는 판정 결과의 grant 만 모은다(0 부여는 빠진다). 기존 시험 src/lib/hr/leaveAttendanceGrants.test.ts 13개는 고치지 않고 그대로 통과해야 한다.
- 바꾼 뒤 163줄이다.

```ts
import {
  addDaysCivil,
  addMonthsCivil,
  computeLeaveGrants,
  parseDateParts,
  type LeaveGrant,
  type LeaveMode,
} from './leaveEntitlement';
import {
  LEAVE_ATTENDANCE_EFFECTIVE_FROM,
  isPerfectMonth,
  judgeRate,
  proportionalHours,
  tallyAttendance,
  type AttendanceInput,
  type AttendanceTally,
} from './leaveAttendanceRate';

export interface LeaveAttendanceOptions {
  input: AttendanceInput;
  today: string;
  effectiveFrom?: string;
}

/** 0 부여의 까닭(leave-attendance-80 SPEC §9). 부여가 있으면 null */
export type GrantZeroReason = 'NO_WORKDAYS' | 'MONTH_NOT_PERFECT' | 'BELOW_80_NO_PERFECT_MONTH';

/** 부여 하나의 판정. source 는 판정 전 법정 부여, grant 는 판정 뒤(null 이면 0 부여). judged=false 면 grant 는 source 그대로 */
export interface GrantJudgement {
  source: LeaveGrant;
  grant: LeaveGrant | null;
  judged: boolean;
  periodStart: string | null;
  tally: AttendanceTally | null;
  perfectMonths: number | null;
  reason: GrantZeroReason | null;
}

/** 시행일 당일·이후 부여만 판정한다. FISCAL 비례분은 판정하지 않는다(설계 §6) */
export function isJudgedGrant(g: LeaveGrant, effectiveFrom: string): boolean {
  return g.grantDate >= effectiveFrom && g.basis !== 'FISCAL_PRORATED';
}

const unjudged = (g: LeaveGrant): GrantJudgement => ({
  source: g, grant: g, judged: false, periodStart: null, tally: null, perfectMonths: null, reason: null,
});

function countPerfectMonths(
  input: AttendanceInput,
  today: string,
  joinDate: string,
  months: number[],
): number {
  let count = 0;
  for (const k of months) {
    const start = addMonthsCivil(joinDate, k - 1);
    const end = addMonthsCivil(joinDate, k);
    if (isPerfectMonth(tallyAttendance(input, start, end, today))) count += 1;
  }
  return count;
}

/** 연차 부여의 판정 기간 시작과 개근을 셀 달(입사 기준 k번째 달). 맞는 기간이 없으면 null */
function annualPeriod(g: LeaveGrant, joinDate: string): { start: string; months: number[] } | null {
  const months: number[] = [];
  if (g.basis === 'ANNIVERSARY') {
    for (let n = 1; n <= 200; n++) {
      if (addMonthsCivil(joinDate, n * 12) !== g.grantDate) continue;
      for (let k = Math.max(12, 12 * (n - 1) + 1); k <= 12 * n; k++) months.push(k);
      return { start: addMonthsCivil(joinDate, (n - 1) * 12), months };
    }
    return null;
  }
  if (g.basis === 'FISCAL_ANNUAL') {
    const start = `${parseDateParts(g.grantDate).y - 1}-01-01`;
    for (let k = 12; ; k++) {
      const last = addDaysCivil(addMonthsCivil(joinDate, k), -1);
      if (last >= g.grantDate) break;
      if (last >= start) months.push(k);
    }
    return { start, months };
  }
  return null;
}

function judgeOne(
  g: LeaveGrant,
  joinDate: string,
  input: AttendanceInput,
  today: string,
  eff: string,
): GrantJudgement {
  if (!isJudgedGrant(g, eff)) return unjudged(g);

  if (g.basis === 'MONTHLY_ACCRUAL') {
    for (let k = 1; k <= 11; k++) {
      if (addMonthsCivil(joinDate, k) !== g.grantDate) continue;
      const periodStart = addMonthsCivil(joinDate, k - 1);
      const tally = tallyAttendance(input, periodStart, g.grantDate, today);
      const base = { source: g, judged: true, periodStart, tally };
      if (!isPerfectMonth(tally)) {
        return { ...base, grant: null, perfectMonths: 0, reason: tally.workdays === 0 ? 'NO_WORKDAYS' : 'MONTH_NOT_PERFECT' };
      }
      return { ...base, grant: tally.projected ? { ...g, projected: true } : g, perfectMonths: 1, reason: null };
    }
    return unjudged(g);
  }

  const period = annualPeriod(g, joinDate);
  if (!period) return unjudged(g);
  const tally = tallyAttendance(input, period.start, g.grantDate, today);
  const base = { source: g, judged: true, periodStart: period.start, tally };
  const pj = tally.projected ? { projected: true } : {};
  const rate = judgeRate(tally);

  if (rate.reason === 'NO_WORKDAYS') return { ...base, grant: null, perfectMonths: null, reason: 'NO_WORKDAYS' };
  if (rate.passed) {
    const full = g.days * 8;
    const h = proportionalHours(full, tally);
    const grant = h < full ? { ...g, days: Math.ceil(h / 8), hours: h, ...pj } : { ...g, ...pj };
    return { ...base, grant, perfectMonths: null, reason: null };
  }

  const c = countPerfectMonths(input, today, joinDate, period.months);
  if (c <= 0) return { ...base, grant: null, perfectMonths: 0, reason: 'BELOW_80_NO_PERFECT_MONTH' };
  return {
    ...base,
    grant: {
      bucket: 'ANNUAL',
      days: c,
      grantDate: g.grantDate,
      expireDate: g.expireDate,
      basis: 'LOW_ATTENDANCE_MONTHLY',
      ...pj,
    },
    perfectMonths: c,
    reason: null,
  };
}

/** asOf 에 유효한 부여마다 판정 결과(판정 밖 부여는 judged=false). 판정은 날짜를 바꾸지 않아 asOf 거르기 뒤에 해도 같다 */
export function judgeLeaveGrants(p: {
  joinDate: string | null;
  asOf: string;
  mode: LeaveMode;
  attendance: LeaveAttendanceOptions;
}): GrantJudgement[] {
  const { joinDate } = p;
  if (!joinDate) return [];
  const { input, today, effectiveFrom } = p.attendance;
  const eff = effectiveFrom ?? LEAVE_ATTENDANCE_EFFECTIVE_FROM;
  return computeLeaveGrants(p).map((g) => judgeOne(g, joinDate, input, today, eff));
}

export function computeLeaveGrantsWithAttendance(p: {
  joinDate: string | null;
  asOf: string;
  mode: LeaveMode;
  attendance?: LeaveAttendanceOptions;
}): LeaveGrant[] {
  if (!p.attendance) return computeLeaveGrants(p);
  return judgeLeaveGrants({ ...p, attendance: p.attendance }).flatMap((j) => (j.grant ? [j.grant] : []));
}
```

### §3 새 파일 src/server/hr/leave/attendanceInput.ts — 그대로 만든다

- 순수 함수 buildAttendance(읽은 행을 판정 입력으로)와 읽기 함수 readEmployeeAttendance(SQL 다섯 개 + 공휴일)로 나눈다. 읽기 SQL 은 load.ts:19-46 의 한 직원 사본이고 FOR UPDATE 를 넣지 않는다. 시각은 SQL 의 to_char 로 UTC 문자열을 받는다(toISOString 을 쓰지 않는다).
- 소정일: 그 직원의 미취소 배정 기간(최초~최종 배정일) 안은 is_holiday 가 false 인 배정일 중 일요일이 아닌 날, 기간 밖은 월~금 − 공휴일 − 5월 1일.
- 휴가가 겹치면 출근(PRESENT)·제외(EXCLUDE)·결근(ABSENT) 순으로 앞선 것을 쓴다. 법정 정책(accrual STATUTORY_ANNUAL·STATUTORY_MONTHLY) 휴가는 출근이고, 그 밖은 attendanceOfLeaveType(leaveTypes.ts:94-98) 그대로다(모르는 코드는 출근 + UNMAPPED_LEAVE_TYPE).
- 자료 오류(DUPLICATE_EVENT·INVALID_CORRECTION·CYCLIC_CORRECTION)는 DATA_ERROR 경고를 달고 firstPunchDate 를 null 로 둔다(설계 §7 — 출퇴근 기준 날을 모두 출근으로 센다). 그 밖의 오류(INVALID_EVENT_TIME 등)는 그대로 던진다.
- 공휴일: 배정 기간 밖 날짜가 있는 해마다 한 번 묻고, 하나라도 실패하거나 공휴일이 0개면 HOLIDAYS_UNAVAILABLE(평일 달력만 쓴다).
- 148줄이다.

```ts
import type { PoolClient } from 'pg';
import { fetchKoreanHolidays } from '@/lib/holidays/koreanHolidays';
import type { AttendanceDay, AttendanceInput, BasisHistoryEntry, DayAttendance } from '@/lib/hr/leaveAttendanceRate';
import { addDaysCivil, addMonthsCivil } from '@/lib/hr/leaveEntitlement';
import { attendanceOfLeaveType } from '@/lib/hr/leaveTypes';
import { groupWorkDays } from '@/server/engines/attendance/calcEvents';
import type { AttendanceEvent, Shift } from '@/server/engines/attendance/types';

export interface HolidayResult { success: boolean; holidays: { date: string; isHoliday: boolean }[] }
/** 공휴일 조회(기본 koreanHolidays.ts:45). 시험은 가짜를 넘긴다 */
export type HolidayFetcher = (year: number) => Promise<HolidayResult>;
/** 직원 전체에 붙는 판정 경고(leave-attendance-80 SPEC §7·§9) */
export type AttendanceFlag = 'UNMAPPED_LEAVE_TYPE' | 'DATA_ERROR' | 'HOLIDAYS_UNAVAILABLE';
/** to 는 포함하지 않는다 */
export interface DateRange { from: string; to: string }
export interface ShiftDay { work_date: string; start_time: string | null; end_time: string | null; break_minutes: number | null; is_holiday: boolean }
export interface LeaveSpan { starts_on: string; ends_on: string; code: string | null; accrual: string | null }
export interface AttendanceRows {
  span: { first: string; last: string } | null;
  shifts: ShiftDay[];
  leaves: LeaveSpan[];
  events: AttendanceEvent[] | null;
  firstEvent: string | null;
  holidays: Set<string> | null;
}
export interface EmployeeAttendance { input: AttendanceInput; flags: AttendanceFlag[] }

const RANK: Record<DayAttendance, number> = { ABSENT: 0, EXCLUDE: 1, PRESENT: 2 };
const DATA_ERRORS = new Set(['DUPLICATE_EVENT', 'INVALID_CORRECTION', 'CYCLIC_CORRECTION']);
const STATUTORY = new Set(['STATUTORY_ANNUAL', 'STATUTORY_MONTHLY']);
const NO_HOLIDAYS: HolidayResult = { success: false, holidays: [] };
const inSpan = (d: string, span: AttendanceRows['span']) => span !== null && span.first <= d && d <= span.last;
const weekday = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();

/** asOf 에 유효한 부여의 판정 기간은 asOf 24개월 전 뒤에 시작하고 FISCAL 개근 달은 한 달 더 앞이다. 2개월 여유를 둔다 */
export function attendanceRange(asOf: string): DateRange {
  return { from: addMonthsCivil(asOf, -26), to: asOf };
}

/** 근무 배정 기간 밖 날짜가 있는 해(공휴일을 물어야 하는 해) */
export function calendarYears(range: DateRange, span: AttendanceRows['span']): number[] {
  const years = new Set<number>();
  for (let d = range.from; d < range.to; d = addDaysCivil(d, 1)) if (!inSpan(d, span)) years.add(Number(d.slice(0, 4)));
  return [...years].sort((a, b) => a - b);
}

/** 읽은 행을 판정 입력으로(SPEC §3·§4). 소정일: 배정 기간 안은 휴일 아닌 배정일(일요일 제외), 밖은 월~금 − 공휴일 − 5월 1일 */
export function buildAttendance(range: DateRange, basisHistory: BasisHistoryEntry[], rows: AttendanceRows): EmployeeAttendance {
  const flags = new Set<AttendanceFlag>();
  const leaveOn = new Map<string, DayAttendance>();
  for (const l of rows.leaves) {
    let kind: DayAttendance = 'PRESENT';
    if (!STATUTORY.has(l.accrual ?? '')) {
      const mapped = attendanceOfLeaveType(l.code);
      kind = mapped.attendance;
      if (mapped.warning) flags.add(mapped.warning);
    }
    for (let d = l.starts_on < range.from ? range.from : l.starts_on; d <= l.ends_on && d < range.to; d = addDaysCivil(d, 1)) {
      const prev = leaveOn.get(d);
      if (prev === undefined || RANK[kind] > RANK[prev]) leaveOn.set(d, kind);
    }
  }
  const assigned = new Map<string, boolean>();
  const shifts = new Map<string, Shift>();
  for (const s of rows.shifts) {
    assigned.set(s.work_date, s.is_holiday);
    if (s.start_time !== null && s.end_time !== null) {
      shifts.set(s.work_date, { start_time: s.start_time, end_time: s.end_time, break_minutes: s.break_minutes ?? 0, is_holiday: s.is_holiday });
    }
  }
  let firstPunchDate = rows.firstEvent;
  let punched = new Set<string>();
  if (rows.events !== null) {
    try {
      punched = new Set(groupWorkDays(rows.events, shifts).keys());
    } catch (e: unknown) {
      if (!(e instanceof Error) || !DATA_ERRORS.has(e.message)) throw e;
      flags.add('DATA_ERROR');
      firstPunchDate = null;
    }
  }
  if (rows.holidays === null) flags.add('HOLIDAYS_UNAVAILABLE');
  const days: Record<string, AttendanceDay> = {};
  for (let d = range.from; d < range.to; d = addDaysCivil(d, 1)) {
    const w = weekday(d);
    const scheduled = inSpan(d, rows.span)
      ? assigned.get(d) === false && w !== 0
      : w >= 1 && w <= 5 && !d.endsWith('-05-01') && !(rows.holidays?.has(d) ?? false);
    days[d] = { scheduled, punched: punched.has(d), leave: leaveOn.get(d) ?? null };
  }
  return { input: { days, basisHistory, firstPunchDate }, flags: [...flags].sort() };
}

const SPAN_SQL = `SELECT to_char(min(work_date), 'YYYY-MM-DD') AS first, to_char(max(work_date), 'YYYY-MM-DD') AS last
  FROM app.shift_assignment WHERE company_id = $1 AND employee_id = $2 AND cancelled_at IS NULL`;
// load.ts:19-30 에서 FOR UPDATE 를 뺀 한 직원 읽기 사본
const SHIFT_SQL = `SELECT to_char(a.work_date, 'YYYY-MM-DD') AS work_date, p.start_time::text AS start_time,
    p.end_time::text AS end_time, p.break_minutes, a.is_holiday
  FROM app.shift_assignment a LEFT JOIN app.shift_pattern p
    ON p.company_id = a.company_id AND p.id = a.shift_pattern_id AND p.cancelled_at IS NULL AND p.status = 'ACTIVE'
  WHERE a.company_id = $1 AND a.employee_id = $2 AND a.work_date BETWEEN $3::date AND $4::date AND a.cancelled_at IS NULL
  ORDER BY a.work_date`;
const LEAVE_SQL = `SELECT to_char(r.starts_on, 'YYYY-MM-DD') AS starts_on, to_char(r.ends_on, 'YYYY-MM-DD') AS ends_on,
    p.code, p.accrual_rule->>'accrual' AS accrual
  FROM app.leave_request r LEFT JOIN app.leave_policy p ON p.company_id = r.company_id AND p.id = r.leave_policy_id
  WHERE r.company_id = $1 AND r.employee_id = $2 AND r.status = 'APPROVED' AND r.cancelled_at IS NULL
    AND r.starts_on < $4::date AND r.ends_on >= $3::date
  ORDER BY r.starts_on, r.id`;
// load.ts:31-46 에서 FOR UPDATE 를 뺀 한 직원 읽기 사본. 시각은 SQL 에서 UTC 문자열로 받는다
const EVENT_SQL = `WITH RECURSIVE relevant(id, correction_of_id) AS (
    SELECT id, correction_of_id FROM app.attendance_event
    WHERE company_id = $1 AND employee_id = $2
      AND occurred_at >= ($3::date::timestamp AT TIME ZONE 'Asia/Seoul')
      AND occurred_at < ($4::date::timestamp AT TIME ZONE 'Asia/Seoul')
    UNION
    SELECT e.id, e.correction_of_id FROM app.attendance_event e JOIN relevant r
      ON e.id = r.correction_of_id OR e.correction_of_id = r.id
    WHERE e.company_id = $1 AND e.employee_id = $2
  ) SELECT e.id, e.event_type, to_char(e.occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS occurred_at,
      e.correction_of_id, e.cancelled_at
    FROM app.attendance_event e JOIN relevant r ON r.id = e.id
    ORDER BY e.occurred_at, e.id`;
const FIRST_SQL = `SELECT to_char(min(occurred_at) AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD') AS first
  FROM app.attendance_event WHERE company_id = $1 AND employee_id = $2 AND cancelled_at IS NULL`;

/** 직원 한 명의 판정 입력을 읽는다. 호출자가 withCompanyWide 안에서 부른다(그 직원의 모든 지점 기록) */
export async function readEmployeeAttendance(client: PoolClient, companyId: string, employeeId: string, range: DateRange,
  basisHistory: BasisHistoryEntry[], holidays: HolidayFetcher = fetchKoreanHolidays): Promise<EmployeeAttendance> {
  const ids = [companyId, employeeId];
  const spanRow = (await client.query<{ first: string | null; last: string | null }>(SPAN_SQL, ids)).rows[0];
  const span = spanRow?.first && spanRow.last ? { first: spanRow.first, last: spanRow.last } : null;
  const shifts = (await client.query<ShiftDay>(SHIFT_SQL, [...ids, addDaysCivil(range.from, -1), range.to])).rows;
  const leaves = (await client.query<LeaveSpan>(LEAVE_SQL, [...ids, range.from, range.to])).rows;
  const punch = basisHistory.some((b) => b.basis === 'PUNCH' && b.from < range.to);
  const events = punch
    ? (await client.query<AttendanceEvent>(EVENT_SQL, [...ids, addDaysCivil(range.from, -1), addDaysCivil(range.to, 1)])).rows
    : null;
  const firstEvent = punch ? (await client.query<{ first: string | null }>(FIRST_SQL, ids)).rows[0]?.first ?? null : null;
  const years = calendarYears(range, span);
  let holidaySet: Set<string> | null = new Set();
  if (years.length > 0) {
    const results = await Promise.all(years.map((y) => holidays(y).catch(() => NO_HOLIDAYS)));
    holidaySet = results.every((r) => r.success && r.holidays.some((h) => h.isHoliday))
      ? new Set(results.flatMap((r) => r.holidays.filter((h) => h.isHoliday).map((h) => h.date)))
      : null;
  }
  return buildAttendance(range, basisHistory, { span, shifts, leaves, events, firstEvent, holidays: holidaySet });
}
```

### §4 src/server/hr/leave/grants.ts — 적힌 줄만 바꾼다(바꾼 뒤 31줄 그대로)

1. :2 `import { computeLeaveGrantsWithAttendance } from '@/lib/hr/leaveAttendanceGrants';` 를 아래 한 줄로 바꾼다.

```ts
import { computeLeaveGrantsWithAttendance, type LeaveAttendanceOptions } from '@/lib/hr/leaveAttendanceGrants';
```

2. :18 주석 · :19 `export function employeeGrants(` 줄 · :20 `  return computeLeaveGrantsWithAttendance(` 줄, 세 줄을 아래 세 줄로 바꾼다. :21 `.filter(...)` 줄과 :22 `}` 는 그대로다.

```ts
/** asOf 에 유효한 부여 중 마지막 재직일 뒤 부여를 뺀 것(SPEC §2 ②). attendance 를 주면 시행일 당일·이후 부여를 출근율로 판정한다 */
export function employeeGrants(emp: GrantEmployee, mode: LeaveMode, asOf: string, attendance?: LeaveAttendanceOptions): LeaveGrant[] {
  return computeLeaveGrantsWithAttendance({ joinDate: emp.hired_on, asOf, mode, attendance })
```

- 호출부 다섯 곳(balance.ts:82·accrual.ts:62·adjust.ts:37·grants.test.ts·tests/pg/pg_leave_accrual_cron.test.ts:91)은 인자 3개 그대로이고 고치지 않는다. balance.ts 만 §5 에서 4번째 인자를 쓴다.

### §5 src/server/hr/leave/balance.ts — 네 곳만 바꾼다(바꾼 뒤 183줄)

B1. :1 `import type { PoolClient } from 'pg';` 다음 줄에 두 줄을 넣는다.

```ts
import { isJudgedGrant } from '@/lib/hr/leaveAttendanceGrants';
import { LEAVE_ATTENDANCE_EFFECTIVE_FROM } from '@/lib/hr/leaveAttendanceRate';
```

   그리고 :4 `import { HttpError } from '@/server/http/errors';` 다음 줄(:5 `./employees` import 앞)에 한 줄을 넣는다.

```ts
import { attendanceRange, type HolidayFetcher, readEmployeeAttendance } from './attendanceInput';
```

B2. :25 `export interface PolicyView` 줄 다음에 두 줄을 넣는다.

```ts
/** 시험만 바꾼다: 시행일(기본 leaveAttendanceRate.ts:7)과 공휴일 조회 */
export interface JudgeOptions { effectiveFrom?: string; holidays?: HolidayFetcher }
```

B3. readLeaveBalance 인자 :38 `  today: string,` 다음, :39 `): Promise<LeaveBalance> {` 앞에 한 줄을 넣는다.

```ts
  opts: JudgeOptions = {},
```

B4. withCompanyWide 안의 :82-83 두 줄

```ts
    const computed = employeeGrants(emp, settings.mode, asOf);
    const windows = leaveWindows(emp.hired_on, computed, asOf);
```

   을 아래 아홉 줄로 바꾼다.

```ts
    const sources = employeeGrants(emp, settings.mode, asOf);
    const eff = opts.effectiveFrom ?? LEAVE_ATTENDANCE_EFFECTIVE_FROM;
    let computed = sources;
    if (sources.some((g) => isJudgedGrant(g, eff))) {
      const att = await readEmployeeAttendance(client, companyId, employeeId, attendanceRange(asOf), settings.basis_history, opts.holidays);
      computed = employeeGrants(emp, settings.mode, asOf, { input: att.input, today, effectiveFrom: eff });
    }
    // 창은 판정 전 부여로 정한다(판정이 0 이어도 기간은 남는다)
    const windows = leaveWindows(emp.hired_on, sources, asOf);
```

- 그 아래 `computed` 를 쓰는 두 곳(:90 FINAL 대조의 match, :98 PROJECTED 반복)은 그대로 둔다 — 판정 뒤 부여로 대조하고 예상한다.
- 호출부 세 곳(src/app/api/v2/hr/leave-balance/route.ts:17, src/app/api/v2/hr/me/leave-balance/route.ts:18, src/server/hr/leave/requestRules.ts:44)과 시험 세 곳(tests/pg/pg_leave_balance.test.ts:31, pg_leave_request_rules.test.ts:47, pg_leave_self_requests.test.ts:73)은 인자 5개 그대로다 — 기본 시행일이라 근태를 읽지 않고 결과가 지금과 같다. 고치지 않는다.

### §6 확인·보고·커밋

- verify 를 포그라운드로 한 번에 돌린다(WSL Postgres 는 떠 있다). 하나라도 실패하면 고친 뒤 처음부터 다시 돌린다.
- REPORT_PGR160-LA3.md 에 쓴다: ① §1 시험을 §2~§5 전에 돌렸을 때의 실패 수(세 파일 모두 실패 예상) ② verify 명령마다 마지막 요약 줄 ③ `wc -l` 로 src 의 owns 여섯 파일 줄 수(leaveAttendanceGrants.ts 163·attendanceInput.ts 148·grants.ts 31·balance.ts 183 예상, 시험 두 파일 포함 전부 199 이하) ④ 남은 막음 — 아래 표를 그대로 옮겨 적는다.

| 파일:줄 | 막음 | 기다리는 기능 |
|---|---|---|
| src/lib/hr/leaveAttendanceRate.ts:7 | 시행일 '9999-12-31' — 판정도 근태 읽기도 하지 않는다 | 시행일 상수 계약(사장님 날짜, ④ 병합 뒤) |
| src/server/hr/leave/accrual.ts:51 | SKIPPED_ATTENDANCE_OFF — 발생 크론이 쓰지 않는다 | PGR161-LA4(④ 판정 스냅샷)와 시행일 상수 |
| src/server/hr/leave/saveSettings.ts:34-35 | 409 ATTENDANCE_RULE_REQUIRED — 방식 켜기 막음 | 시행일 상수 |
| src/server/hr/leave/requestRules.ts:44 | 막음 아님 — 상수를 바꾸면 승인 트랜잭션 안에서 근태·공휴일을 읽는다(설계 SPEC.md:125·:256-259 는 스냅샷 ID 읽기만) | 시행일 상수 계약에서 스냅샷 읽기로 바꾼다(G1 파일이라 이 계약 밖) |

- 아래 커밋을 한 번 한다(owns 일곱 파일 + REPORT, PLAN.md 제외). 커밋 훅(lint-staged)이 끝날 때까지 기다린다:

git commit -m "feat(hr): PGR160 연차 출근율 판정 연결(시행일 상수 그대로) — 판정 결과 함수·근태 입력 어댑터·잔여 조회가 시행일 뒤 부여를 판정"

## 허용

- §1 시험 세 파일·§3 모듈 새로 만들기, §2 파일 전체 바꾸기, §4·§5 의 적힌 줄 편집, REPORT 쓰기, §6 의 커밋 한 번.

## 금지

- src/lib/hr/leaveAttendanceRate.ts:7 '9999-12-31' 수정 금지. 판정을 켜는 것은 시험에서 readLeaveBalance 의 opts.effectiveFrom 으로만 한다 — vi.mock 으로 상수·readEmployeeAttendance·fetchKoreanHolidays·readLeaveSettings 를 바꾸는 것 금지.
- src/server/hr/leave/accrual.ts:51 SKIPPED_ATTENDANCE_OFF·src/server/hr/leave/saveSettings.ts:34-35 ATTENDANCE_RULE_REQUIRED 수정·우회 금지. 이 계약에서 accrual.ts 를 고치는 것 금지(③ 만 병합된 채 상수가 바뀌면 accrual.ts:62 가 판정 없이 부여하므로 상수는 ④ 뒤에만 바뀐다).
- 법보다 더 주는 대체 금지: NO_WORKDAYS·MONTH_NOT_PERFECT·BELOW_80_NO_PERFECT_MONTH 는 부여 0 이다. DATA_ERROR·HOLIDAYS_UNAVAILABLE 일 때 15일이나 법정 일수를 판정 없이 주는 분기 금지 — DATA_ERROR 는 출퇴근 기준 날을 출근으로 세는 것(설계 §7)뿐이고 HOLIDAYS_UNAVAILABLE 은 월~금 달력으로 세는 것뿐이다. 판정이 0 인 부여를 법정 부여로 되돌리는 것 금지.
- 창(leaveWindows)을 판정 뒤 부여로 계산하는 것 금지(§5 B4 — 0 부여여도 기간은 남는다).
- readLeaveBalance·employeeGrants 의 호출부(src/app/api/v2/hr/leave-balance/route.ts:17, src/app/api/v2/hr/me/leave-balance/route.ts:18, src/server/hr/leave/requestRules.ts:44, src/server/hr/leave/adjust.ts:37, src/server/hr/leave/accrual.ts:62)와 G1·G2 파일(transition·cancel 라우트, hr_approval_hr2.ts, requestRules.ts) 수정 금지.
- src/server/engines/attendance/load.ts·calcEvents.ts·calcTime.ts·types.ts, src/lib/hr/leaveAttendanceRate.ts·leaveEntitlement.ts·leaveTypes.ts, src/lib/holidays/koreanHolidays.ts, src/server/hr/leave/settings.ts·employees.ts·accrual.ts·saveSettings.ts, tests/pg/fixtures 의 모든 파일 수정 금지. db/migrations 수정 금지.
- 근태 읽기 SQL 에 FOR UPDATE 금지. src 에 `.toISOString()` 금지(주석 포함).
- 시험 단언을 바꾸거나 지우거나 it.skip 하는 것, 시험 순서 바꾸기, 기존 src/lib/hr/leaveAttendanceGrants.test.ts 13개 시험 수정 금지. 기능 삭제·503 대체 금지.
- `as any` 금지. `--no-verify` 금지. t 라는 이름의 함수 금지(scripts/check_i18n.js 동적 검사). 새 코드에 `userId`·`companyCode`·`createdAt`·`updatedAt`·`isDeleted` 식별자 금지(eslint.config.mjs:41-63, scripts/harness/lint-flat.mjs:8 경고 상한).
- 운영 DB·push 금지. owns 밖 파일 수정 금지. PLAN.md:1 수정 금지. BOM 금지. 파일은 편집 도구로 UTF-8·LF 로 만든다(셸 리다이렉트 금지).
