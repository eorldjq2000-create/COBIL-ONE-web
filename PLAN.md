---
intent: "PGR161-LA4: 연차 출근율 80% 판정 조각 ④(설계 leave-attendance-80 SPEC §9 판정 스냅샷·§13 ④) — 0074 로 leave_entitlement_check 에 판정 열·0 부여 사유·FINAL 불변 가드를 더하고, 발생 크론 writeCompanyAccruals 가 판정 결과를 PROVISIONAL/FINAL 스냅샷으로 쓰며 PROVISIONAL 을 FINAL 로 올릴 때 차이만큼 ACCRUAL 을 더한다. 잔여 조회는 저장된 status·reason 을 보여 준다. ③(PGR160-LA3) 병합 뒤 그 레인에서 디스패치, 시행일 상수(leaveAttendanceRate.ts:7 '9999-12-31')는 그대로"
risk: high
owns:
  - db/migrations/0074_leave_entitlement_judgement.sql
  - src/server/hr/leave/snapshot.ts
  - src/server/hr/leave/snapshot.test.ts
  - src/server/hr/leave/accrual.ts
  - src/server/hr/leave/grants.ts
  - src/server/hr/leave/balance.ts
  - tests/pg/pg_leave_judgement_snapshot.test.ts
  - REPORT_PGR161-LA4.md
owns_source: "클로드 확인(A:/lanes/pgr35-all fffadaaf, 11-21). 이 계약의 grants.ts·balance.ts 줄 번호는 PGR160-LA3 병합 뒤 기준이다(③ 뒤 grants.ts 31줄, balance.ts 183줄). 표 0073_leave_accrual.sql:36-61 leave_entitlement_check(:45 granted_hours 의 이름 없는 CHECK 는 PG 가 leave_entitlement_check_granted_hours_check 로 이름 붙인다), :62-63 미취소 유일 색인, :75 cobil_app 에 select·insert·update, :76-81 enforce_scope·touch_audit·audit_mutation 트리거(BEFORE UPDATE 는 이름순이라 enforce_scope, final_entitlement_check_guard, touch_audit 차례), :134-135 함수 revoke·grant 모양. 0001_init.sql:3668-3687 enforce_scope_company(검사만), :3689-3694 touch_audit_columns, :4269 append_only_leave(원장 UPDATE·DELETE 막음 — 차이는 새 ACCRUAL 행), 0015_attendance.sql:93-106 USE 행 없는 휴가의 관리자 취소 허용. 발생 accrual.ts:11-12 ATTENDANCE_RULE_OFF·:33-39 SQL·:42-79 writeCompanyAccruals(:51 SKIPPED_ATTENDANCE_OFF, :58-61 expired_active, :62-75 쓰기·mismatched)·:82-106 runLeaveAccrual. 호출부 src/app/api/v2/cron/leave-accrual/route.ts:13 runLeaveAccrual() 인자 없음, tests/pg/pg_leave_accrual_cron.test.ts:29 writeCompanyAccruals 인자 4개·:40 runLeaveAccrual 인자 1개(전부 그대로). 판정은 ③ 의 leaveAttendanceGrants.ts judgeLeaveGrants·isJudgedGrant·GrantJudgement 와 attendanceInput.ts readEmployeeAttendance·attendanceRange·HolidayFetcher·AttendanceFlag. 형 leaveAttendanceRate.ts:27-35 AttendanceTally(warnings 는 UNVERIFIED 뿐), grants.ts:4-7 GrantEmployee·:14-16 grantHours. 시험 준비 pg_leave_accrual_fixture.ts:17-19·:28-40·:60-64·:70, 마이그레이션 실행 scripts/db/migrate.mjs:69-72(db/migrations 의 .sql 을 이름순으로 읽는다)"
tests_checked:
  - "tests/pg/pg_leave_accrual_cron.test.ts — 판정을 켠 실행(:46·:58-60·:72·:88·:99-104·:114, ON)은 휴가·출퇴근이 없는 직원뿐이라 모두 개근이다. 기본 공휴일 조회가 실패(키 없음)해 PROVISIONAL 로 써도 ACCRUAL 은 같이 쓰고, 다시 돌리면 저장 PROVISIONAL 은 그대로 두거나 차이 0 으로 FINAL 로 올려 written 0 이다. :114 관리자 4시간 행은 status 기본 FINAL 이라 mismatched 1·:117 granted_hours 4 그대로, :39·:40 기본 시행일은 SKIPPED_ATTENDANCE_OFF, :133 요약 키 그대로(고치지 않음, verify 에 넣음)"
  - "tests/pg/pg_leave_balance.test.ts:106-107·:128-138 — objectContaining·toMatchObject 라 reason 이 더해져도 같고, 관리자가 넣은 행은 status 기본 FINAL 이라 mismatch 가 그대로 true 다(고치지 않음, verify 에 넣음)"
  - "tests/pg/pg_leave_accrual_schema.test.ts:116-131 — 0시간 INSERT 는 새 제약 leave_entitlement_check_hours_reason 으로 23514, 취소 UPDATE 는 취소 열만 바뀌어 가드가 허용, :154-163 FORCE RLS 그대로(고치지 않음, verify 에 넣음)"
  - "tests/pg/migrate.test.ts:38·migrate_checksum_eol.test.ts·sec_hardening.test.ts:51-86 — 마이그레이션은 이름순으로 모두 적용되고(migrate.mjs:69-72), 새 함수는 SECURITY DEFINER 가 아니다(고치지 않음, verify 에 넣음)"
  - "tests/pg/pg_leave_settings_adjust.test.ts:33 — 건수만 센다. adjust.ts:37 은 employeeGrants·leaveWindows 를 그대로 부른다(고치지 않음, verify 에 넣음)"
  - "③ 의 시험 src/lib/hr/leaveAttendanceGrants.judge.test.ts·src/server/hr/leave/attendanceInput.test.ts·tests/pg/pg_leave_attendance_input.test.ts — ③ 병합 레인에 있고 고치지 않는다. pg_leave_attendance_input 은 발생 크론을 돌리지 않아 저장 행이 없다(verify 에 넣음)"
  - "src/server/hr/leave/grants.test.ts — employeeGrants·leaveWindows·grantHours 만 시험한다. employeeJudgements 는 snapshot.test.ts 에서 시험한다(고치지 않음, verify 에 넣음)"
  - "src/app/api/v2/cron/leave-accrual/route.ts:13 — runLeaveAccrual() 를 인자 없이 부른다. 새 3번째 인자는 기본값이라 그대로(확인만)"
  - "plan-lint 의 기본 이름(accrual·grants·balance·snapshot) 일치 시험은 위 목록으로 확인했다(정보)"
verify: npx vitest run src/server/hr/leave/snapshot.test.ts src/lib/hr/leaveAttendanceGrants.judge.test.ts src/server/hr/leave/attendanceInput.test.ts src/lib/hr/leaveAttendanceGrants.test.ts src/lib/hr/leaveAttendanceRate.test.ts src/lib/hr/leaveEntitlement.test.ts src/lib/hr/leaveTypes.test.ts src/lib/hr/leaveTypes.attendance.test.ts src/server/hr/leave/grants.test.ts src/lib/holidays/koreanHolidays.test.ts src/server/engines/attendance/__tests__/calc.test.ts src/server/resources/domains/hr_approval_hr2.hooks.test.ts && npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_judgement_snapshot.test.ts tests/pg/pg_leave_attendance_input.test.ts tests/pg/pg_leave_read.test.ts tests/pg/pg_leave_accrual_schema.test.ts tests/pg/pg_leave_balance.test.ts tests/pg/pg_leave_settings_adjust.test.ts tests/pg/pg_leave_accrual_cron.test.ts tests/pg/pg_leave_request_rules.test.ts tests/pg/pg_leave_self_requests.test.ts tests/pg/pg_leave_cancel_lock_order.test.ts tests/pg/migrate.test.ts tests/pg/migrate_checksum_eol.test.ts tests/pg/sec_hardening.test.ts && npx tsc --noEmit -p tsconfig.json && npx tsc --noEmit -p tsconfig.strict.json && npm run check-i18n && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && node scripts/harness/kst-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR161-LA4 — 연차 판정 스냅샷(0074 판정 열·FINAL 불변·발생 크론 PROVISIONAL/FINAL)

설계: A:/lanes/_drafts/design/leave-attendance-80/SPEC.md §9(판정 스냅샷)·§13 ④, A:/lanes/_drafts/design/pg-leave-accrual/SPEC.md §0·§2·§10-1. 사장님 채택: 경로 (가) PG v2, §12 Q1~Q6 추천안("추천안대로 가자").
순서: PGR160-LA3(③) 병합 → 이 계약(④, ③ 이 들어간 레인에서만 디스패치 — ③ 의 attendanceInput.ts·judgeLeaveGrants 를 쓴다) → 시행일 상수 계약(사장님이 날짜를 정한 뒤) → H.
i18n: 해당 없음(화면 문구를 만들지 않는다).
줄 번호: grants.ts·balance.ts 는 ③ 병합 뒤 줄 번호다. 시작 전에 `wc -l src/server/hr/leave/grants.ts src/server/hr/leave/balance.ts` 가 31·183 이고 src/server/hr/leave/attendanceInput.ts 가 있는지 본다. 하나라도 아니면(③ 미병합) 아무 파일도 고치지 말고 REPORT_PGR161-LA4.md 에 그 사실만 적고 멈춘다.

## 할 일

### §1 실패하는 시험 먼저 — 새 파일 두 개

아래 두 파일을 그대로 만든다. §2~§6 전에는 snapshot 모듈·employeeJudgements·0074 열이 없어 두 파일 모두 빨갛다. 다음 두 명령을 한 번씩 돌려 실패 수를 REPORT ①에 적는다: `npx vitest run src/server/hr/leave/snapshot.test.ts`, `npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_judgement_snapshot.test.ts`.

#### 1-1 새 파일 src/server/hr/leave/snapshot.test.ts

```ts
import { describe, expect, it } from 'vitest';
import type { GrantJudgement } from '@/lib/hr/leaveAttendanceGrants';
import type { AttendanceTally } from '@/lib/hr/leaveAttendanceRate';
import type { LeaveGrant } from '@/lib/hr/leaveEntitlement';
import type { AttendanceFlag } from './attendanceInput';
import { employeeJudgements } from './grants';
import { type PendingLeave, type SnapshotRow, snapshotRow, snapshotValues } from './snapshot';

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
```

#### 1-2 새 파일 tests/pg/pg_leave_judgement_snapshot.test.ts

시험 순서를 바꾸지 않는다 — runA 는 실행마다 회사 A 직원 전부를 다시 돌므로 앞 시험 직원의 행이 남아 있고, 기대값은 그것까지 넣어 셌다(앞 직원은 매번 저장 FINAL 과 같거나 PROVISIONAL 그대로라 written 에 더해지지 않는다). 날짜 메모: 입사 2025-03-15(토요일), 첫 월차 부여일 04-15, 판정 기간 2025-03-15 이상 04-15 미만의 평일 21일, 04-02·04-03 은 수·목요일.

```ts
import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { writeCompanyAccruals } from '../../src/server/hr/leave/accrual';
import type { HolidayFetcher } from '../../src/server/hr/leave/attendanceInput';
import { readLeaveBalance } from '../../src/server/hr/leave/balance';
import { ATTENDANCE_BASIS_KEY, LEAVE_ACCRUAL_KEY } from '../../src/server/hr/leave/settings';
import {
  createLeaveEnv, destroyLeaveEnv, inRequest, seedLeaveEmployee, seedSetting, seedStatutoryPolicies, type LeaveEnv,
} from './fixtures/pg_leave_accrual_fixture';

const ON = '2000-01-01';
const HIRED = '2025-03-15';
const GRANT = '2025-04-15';
const okFetcher = vi.fn(async (y: number) => ({ success: true, holidays: [{ date: `${y}-01-01`, isHoliday: true }] }));
const failFetcher = vi.fn(async () => ({ success: false, holidays: [] }));
const DONE = (written: number) => ({ kind: 'DONE', written, mismatched: 0, expired_active: 0 });

describe('PGR161 연차 판정 스냅샷 — 시험 순서를 바꾸지 않는다(실행마다 회사 A 직원 전부를 다시 돈다)', () => {
  let env: LeaveEnv;
  let sick: string;
  beforeAll(async () => {
    env = await createLeaveEnv();
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'HIRE_DATE' }, '2020-01-01T00:00:00Z');
    await seedStatutoryPolicies(env);
    sick = crypto.randomUUID();
    await env.admin.query(`INSERT INTO app.leave_policy (id, company_id, code, name, accrual_rule, valid_from)
      VALUES ($1, $2, 'SICK_UNPAID', '병가 (무급)', '{}', '2020-01-01')`, [sick, env.seed.companyAId]);
  });
  afterAll(async () => { await destroyLeaveEnv(env); });

  const runA = (today: string, eff = ON, holidays: HolidayFetcher = okFetcher) =>
    inRequest(env, (c) => writeCompanyAccruals(c, env.seed.companyAId, today, eff, holidays));
  const emp = () => seedLeaveEmployee(env, { hiredOn: HIRED });
  const leave = async (employeeId: string, on: string, status = 'APPROVED') => (await env.admin.query(
    `INSERT INTO app.leave_request (id, company_id, branch_id, document_no, employee_id, leave_policy_id, starts_on, ends_on, units, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $7, 8, $8) RETURNING id`,
    [crypto.randomUUID(), env.seed.companyAId, env.seed.branchAId, `LR-${crypto.randomUUID()}`, employeeId, sick, on, status])).rows[0].id as string;
  const check = async (employeeId: string) => (await env.admin.query(`SELECT id, basis, granted_hours, status, reason,
      to_char(period_start, 'YYYY-MM-DD') AS period_start, scheduled_days, excluded_days, attended_days, perfect_months,
      absent_dates::text[] AS absent_dates, flags, to_char(effective_from, 'YYYY-MM-DD') AS effective_from
    FROM app.leave_entitlement_check WHERE employee_id = $1 AND grant_date = $2 AND cancelled_at IS NULL`, [employeeId, GRANT])).rows[0];
  const accruals = async (employeeId: string) => (await env.admin.query(`SELECT units::text AS units, idempotency_key, source_id
    FROM app.leave_ledger WHERE employee_id = $1 AND event_type = 'ACCRUAL' ORDER BY id`, [employeeId])).rows;

  it('시행일 전 부여는 근태를 읽지 않고 판정 열 없이 FINAL 로 쓴다', async () => {
    const e = await emp();
    okFetcher.mockClear();
    expect(await runA('2025-04-16', '2025-05-01')).toEqual(DONE(1));
    expect(okFetcher).not.toHaveBeenCalled();
    expect(await check(e)).toMatchObject({ basis: 'MONTHLY_ACCRUAL', granted_hours: 8, status: 'FINAL', reason: null, period_start: null,
      scheduled_days: null, excluded_days: null, attended_days: null, perfect_months: null, absent_dates: [], flags: [],
      effective_from: '2025-05-01' });
  });

  it('판정한 부여는 부여일 당일 PROVISIONAL 과 ACCRUAL 1행, 다음 날 FINAL 로 올리고 차이가 없으면 ACCRUAL 을 더하지 않는다. FINAL 은 못 바꾼다', async () => {
    const e = await emp();
    okFetcher.mockClear();
    expect(await runA(GRANT)).toEqual(DONE(1));
    expect(okFetcher.mock.calls.map((c) => c[0])).toEqual([2023, 2024, 2025]);
    const first = await check(e);
    expect(first).toMatchObject({ granted_hours: 8, status: 'PROVISIONAL', reason: null, period_start: HIRED, scheduled_days: 21,
      excluded_days: 0, attended_days: 21, perfect_months: 1, absent_dates: [], flags: [] });
    expect(await runA('2025-04-16')).toEqual(DONE(0));
    expect((await check(e)).status).toBe('FINAL');
    expect(await accruals(e)).toEqual([{ units: '8.0000', idempotency_key: `accrual:${first.id}`, source_id: first.id }]);
    await expect(env.admin.query('UPDATE app.leave_entitlement_check SET granted_hours = 16 WHERE id = $1', [first.id]))
      .rejects.toMatchObject({ code: '23514', message: 'FINAL_ENTITLEMENT_IMMUTABLE' });
  });

  it('판정 기간에 무급 병가 하루가 있으면 0시간·MONTH_NOT_PERFECT 로 FINAL, ACCRUAL 은 쓰지 않는다', async () => {
    const e = await emp();
    await leave(e, '2025-04-02');
    expect(await runA('2025-04-16')).toEqual(DONE(0));
    expect(await check(e)).toMatchObject({ basis: 'MONTHLY_ACCRUAL', granted_hours: 0, status: 'FINAL', reason: 'MONTH_NOT_PERFECT',
      scheduled_days: 21, attended_days: 20, perfect_months: 0, absent_dates: ['2025-04-02'], flags: [] });
    expect(await accruals(e)).toEqual([]);
  });

  it('공휴일 조회가 실패하면 PROVISIONAL·HOLIDAYS_UNAVAILABLE, 휴가가 취소된 뒤 다음 실행에 FINAL 8시간과 차이 ACCRUAL 1행', async () => {
    const e = await emp();
    const req = await leave(e, '2025-04-03');
    expect(await runA('2025-04-16', ON, failFetcher)).toEqual(DONE(0));
    const first = await check(e);
    expect(first).toMatchObject({ granted_hours: 0, status: 'PROVISIONAL', reason: 'MONTH_NOT_PERFECT', flags: ['HOLIDAYS_UNAVAILABLE'] });
    await env.admin.query(`UPDATE app.leave_request SET cancelled_at = clock_timestamp(), cancelled_by = $2, cancel_reason = '시험 취소'
      WHERE id = $1`, [req, env.seed.memberAId]);
    expect(await runA('2025-04-17')).toEqual(DONE(1));
    expect(await check(e)).toMatchObject({ id: first.id, granted_hours: 8, status: 'FINAL', reason: null, flags: [] });
    expect(await accruals(e)).toEqual([{ units: '8.0000', idempotency_key: `accrual-final:${first.id}`, source_id: first.id }]);
  });

  it('PROVISIONAL 8시간이 승인 휴가로 0 이 되면 FINAL 로 올리며 -8 ACCRUAL 을 더하고, 잔여는 0·FINAL·사유를 보여 준다', async () => {
    const e = await emp();
    expect(await runA('2025-04-16', ON, failFetcher)).toEqual(DONE(1));
    const first = await check(e);
    expect(first).toMatchObject({ granted_hours: 8, status: 'PROVISIONAL', flags: ['HOLIDAYS_UNAVAILABLE'] });
    await leave(e, '2025-04-03');
    expect(await runA('2025-04-17')).toEqual(DONE(1));
    expect(await check(e)).toMatchObject({ granted_hours: 0, status: 'FINAL', reason: 'MONTH_NOT_PERFECT' });
    expect((await accruals(e)).map((r) => [r.units, r.idempotency_key]))
      .toEqual([['8.0000', `accrual:${first.id}`], ['-8.0000', `accrual-final:${first.id}`]]);
    const b = await inRequest(env, (c) => readLeaveBalance(c, env.seed.companyAId, e, '2025-04-17', '2025-04-17',
      { effectiveFrom: ON, holidays: okFetcher }));
    expect(b.monthly?.allocated_hours).toBe(0);
    expect(b.grants).toEqual([{ bucket: 'MONTHLY', grant_date: GRANT, expire_date: '2026-03-14', hours: 0, basis: 'MONTHLY_ACCRUAL',
      status: 'FINAL', reason: 'MONTH_NOT_PERFECT', mismatch: false }]);
    expect(b.mismatch).toBe(false);
  });

  it('판정 기간과 겹치는 승인 대기 휴가가 있으면 PENDING_LEAVE 로 PROVISIONAL 이다(부여는 막지 않는다)', async () => {
    const e = await emp();
    await leave(e, '2025-04-03', 'SUBMITTED');
    expect(await runA('2025-04-16')).toEqual(DONE(1));
    expect(await check(e)).toMatchObject({ granted_hours: 8, status: 'PROVISIONAL', flags: ['PENDING_LEAVE'] });
  });

  it('출퇴근 기준 회사의 정정 사슬이 끊기면 DATA_ERROR·UNVERIFIED 로 PROVISIONAL 이고 모두 출근으로 보아 8시간이다', async () => {
    const B = env.seed.companyBId;
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'HIRE_DATE' }, '2020-01-01T00:00:00Z', { companyId: B });
    await seedSetting(env, ATTENDANCE_BASIS_KEY, { basis: 'PUNCH' }, '2020-01-01T00:00:00Z', { companyId: B });
    await seedStatutoryPolicies(env, B);
    const e = await seedLeaveEmployee(env, { hiredOn: HIRED, companyId: B });
    await env.admin.query(`INSERT INTO app.attendance_event (company_id, branch_id, employee_id, event_type, occurred_at, source,
      correction_of_id, idempotency_key) VALUES ($1, NULL, $2, 'CORRECTION', '2025-04-01T09:00:00+09:00', 'FIXTURE', $3, $4)`,
    [B, e, crypto.randomUUID(), crypto.randomUUID()]);
    expect(await inRequest(env, (c) => writeCompanyAccruals(c, B, '2025-04-16', ON, okFetcher),
      { companyId: B, user_id: env.seed.userBId })).toEqual(DONE(1));
    expect(await check(e)).toMatchObject({ granted_hours: 8, status: 'PROVISIONAL', flags: ['DATA_ERROR', 'UNVERIFIED'] });
  });
});
```

### §2 새 파일 db/migrations/0074_leave_entitlement_judgement.sql — 그대로 만든다

- status 기본값은 'FINAL' 이다 — 0073 으로 이미 쓴 행과 관리자가 넣는 행은 FINAL 로 읽힌다.
- 0073_leave_accrual.sql:45 의 granted_hours CHECK(granted_hours > 0, PG 이름 leave_entitlement_check_granted_hours_check)를 지우고 leave_entitlement_check_hours_reason(시간이 0 보다 크면 사유 없음, 시간이 0 이면 사유 있음)으로 바꾼다. 음수 시간은 두 경우 모두 아니라 막힌다.
- FINAL 행에서 감사·취소 열(updated_at·updated_by·row_version·cancelled_at·cancelled_by·cancel_reason) 밖의 값이 바뀌면 23514 FINAL_ENTITLEMENT_IMMUTABLE 이다. PROVISIONAL 행은 갱신된다(발생 크론의 FINAL 올리기).
- 0073_leave_accrual.sql 은 고치지 않는다. 새 함수는 SECURITY DEFINER 가 아니다.

```sql
-- 0074_leave_entitlement_judgement.sql: PGR161 연차 출근율 판정 스냅샷(설계 leave-attendance-80 SPEC §9). 0 부여도 사유와 함께 남기고 FINAL 은 취소 말고 바꾸지 않는다
alter table app.leave_entitlement_check
  add column status text not null default 'FINAL' check (status in ('FINAL', 'PROVISIONAL')),
  add column reason text check (reason in ('NO_WORKDAYS', 'MONTH_NOT_PERFECT', 'BELOW_80_NO_PERFECT_MONTH')),
  add column period_start date,
  add column scheduled_days integer check (scheduled_days >= 0),
  add column excluded_days integer check (excluded_days >= 0),
  add column attended_days integer check (attended_days >= 0),
  add column perfect_months integer check (perfect_months >= 0),
  add column absent_dates date[] not null default '{}',
  add column flags text[] not null default '{}'
    check (flags <@ array['UNVERIFIED', 'UNMAPPED_LEAVE_TYPE', 'DATA_ERROR', 'HOLIDAYS_UNAVAILABLE', 'PENDING_LEAVE']::text[]),
  add column effective_from date;
alter table app.leave_entitlement_check drop constraint leave_entitlement_check_granted_hours_check;
alter table app.leave_entitlement_check add constraint leave_entitlement_check_hours_reason check (
  (granted_hours > 0 and reason is null) or (granted_hours = 0 and reason is not null));
create function app.guard_final_entitlement_check() returns trigger
language plpgsql set search_path = app, pg_temp as $$
begin
  if old.status = 'FINAL' and (to_jsonb(new) - array['updated_at', 'updated_by', 'row_version', 'cancelled_at', 'cancelled_by', 'cancel_reason'])
      is distinct from (to_jsonb(old) - array['updated_at', 'updated_by', 'row_version', 'cancelled_at', 'cancelled_by', 'cancel_reason']) then
    raise exception using errcode = '23514', message = 'FINAL_ENTITLEMENT_IMMUTABLE';
  end if;
  return new;
end; $$;
create trigger final_entitlement_check_guard before update on app.leave_entitlement_check
  for each row execute function app.guard_final_entitlement_check();
revoke all on function app.guard_final_entitlement_check() from public;
grant execute on function app.guard_final_entitlement_check() to cobil_app;
```

### §3 새 파일 src/server/hr/leave/snapshot.ts — 그대로 만든다

- snapshotRow: 판정 하나를 0074 열 14개로 바꾼다. 판정한 부여(judged)만 경고를 단다 — ③ 직원 경고(UNMAPPED_LEAVE_TYPE·DATA_ERROR·HOLIDAYS_UNAVAILABLE) + 집계 경고(UNVERIFIED) + 판정 기간(periodStart 이상, 부여일 미만)과 겹치는 승인 대기 휴가가 있으면 PENDING_LEAVE.
- status: 판정 밖 부여는 FINAL. 판정한 부여는 오늘이 부여일보다 뒤이고 보류 경고(DATA_ERROR·HOLIDAYS_UNAVAILABLE·PENDING_LEAVE)가 없을 때만 FINAL, 아니면 PROVISIONAL.
- granted_hours 는 판정 뒤 부여의 시간(grants.ts:14-16 grantHours), 0 부여면 0 이고 reason 에 ③ 의 사유를 그대로 둔다. basis 는 판정 뒤 부여의 basis(0 부여면 원래 부여의 basis).

```ts
import type { GrantJudgement } from '@/lib/hr/leaveAttendanceGrants';
import type { AttendanceFlag } from './attendanceInput';
import { grantHours } from './grants';

/** 판정 스냅샷 경고(0074 flags 열과 같은 목록) */
export type SnapshotFlag = AttendanceFlag | 'UNVERIFIED' | 'PENDING_LEAVE';
export interface PendingLeave { starts_on: string; ends_on: string }
/** leave_entitlement_check 한 행(0074 열) */
export interface SnapshotRow {
  basis: string; grant_date: string; expire_date: string; granted_hours: number; status: 'FINAL' | 'PROVISIONAL';
  reason: string | null; period_start: string | null; scheduled_days: number | null; excluded_days: number | null;
  attended_days: number | null; perfect_months: number | null; absent_dates: string[]; flags: SnapshotFlag[]; effective_from: string;
}
/** 이 경고가 있으면 확정하지 않는다(SPEC §9) */
const HOLD = new Set<SnapshotFlag>(['DATA_ERROR', 'HOLIDAYS_UNAVAILABLE', 'PENDING_LEAVE']);

/** 판정 하나를 스냅샷 행으로. FINAL 은 부여일 다음 날부터, 보류 경고가 없을 때만. 판정 밖 부여는 바로 FINAL */
export function snapshotRow(j: GrantJudgement, today: string, effectiveFrom: string, attendanceFlags: AttendanceFlag[],
  pending: PendingLeave[]): SnapshotRow {
  const flags = new Set<SnapshotFlag>();
  const start = j.periodStart;
  if (j.judged && start !== null) {
    for (const f of attendanceFlags) flags.add(f);
    for (const w of j.tally?.warnings ?? []) flags.add(w);
    if (pending.some((p) => p.ends_on >= start && p.starts_on < j.source.grantDate)) flags.add('PENDING_LEAVE');
  }
  const final = !j.judged || (today > j.source.grantDate && ![...flags].some((f) => HOLD.has(f)));
  const tally = j.tally;
  return {
    basis: (j.grant ?? j.source).basis,
    grant_date: j.source.grantDate,
    expire_date: j.source.expireDate,
    granted_hours: j.grant ? grantHours(j.grant) : 0,
    status: final ? 'FINAL' : 'PROVISIONAL',
    reason: j.reason,
    period_start: j.periodStart,
    scheduled_days: tally ? tally.scheduledTotal : null,
    excluded_days: tally ? tally.excluded : null,
    attended_days: tally ? tally.attended : null,
    perfect_months: j.perfectMonths,
    absent_dates: tally ? tally.absentDates : [],
    flags: [...flags].sort(),
    effective_from: effectiveFrom,
  };
}

/** INSERT·UPDATE 값 14개(열 순서는 accrual.ts COLS) */
export function snapshotValues(s: SnapshotRow): unknown[] {
  return [s.basis, s.grant_date, s.expire_date, s.granted_hours, s.status, s.reason, s.period_start, s.scheduled_days,
    s.excluded_days, s.attended_days, s.perfect_months, s.absent_dates, s.flags, s.effective_from];
}
```

### §4 src/server/hr/leave/grants.ts — 적힌 줄만 바꾼다(③ 뒤 31줄 → 37줄)

1. :2 `import { computeLeaveGrantsWithAttendance, type LeaveAttendanceOptions } from '@/lib/hr/leaveAttendanceGrants';` 를 아래 한 줄로 바꾼다.

```ts
import { computeLeaveGrantsWithAttendance, type GrantJudgement, judgeLeaveGrants, type LeaveAttendanceOptions } from '@/lib/hr/leaveAttendanceGrants';
```

2. employeeGrants 를 닫는 :22 `}` 다음 줄에 빈 줄 하나와 아래 다섯 줄을 넣는다(그 뒤 :23 빈 줄·:24 leaveWindows 주석은 그대로 밀린다).

```ts
/** employeeGrants 와 같은 부여를 판정 결과째로(발생 크론이 스냅샷을 쓴다) */
export function employeeJudgements(emp: GrantEmployee, mode: LeaveMode, asOf: string, attendance: LeaveAttendanceOptions): GrantJudgement[] {
  return judgeLeaveGrants({ joinDate: emp.hired_on, asOf, mode, attendance })
    .filter((j) => emp.last_day === null || j.source.grantDate <= emp.last_day);
}
```

- 호출부는 §5 의 accrual.ts 와 §1-1 의 snapshot.test.ts 둘뿐이다. employeeGrants·leaveWindows·grantHours 는 바꾸지 않는다.

### §5 src/server/hr/leave/accrual.ts — 파일 전체를 아래로 바꾼다

- 그대로 두는 것: CompanyAccrualResult·AccrualSummary 모양, lockAttendance·mode OFF·SKIPPED_ATTENDANCE_OFF·정책 없음 SKIPPED 의 순서, expired_active, runLeaveAccrual 의 회사별 실행·오류 세기. SKIPPED_ATTENDANCE_OFF 줄은 바꾼 뒤 :80 이다.
- 판정 대상 부여(③ isJudgedGrant)가 있는 직원만 근태(③ readEmployeeAttendance, attendanceRange(today))와 승인 대기 휴가를 읽는다. 없으면 근태를 읽지 않고 판정 밖 부여를 FINAL 로 쓴다.
- 새 행(INSERT 성공): granted_hours 가 0 보다 크면 ACCRUAL 1행(키 accrual:체크id, written +1), 0 이면 ACCRUAL 을 쓰지 않는다.
- 이미 있는 행(INSERT 충돌): 저장 행이 없거나 저장 FINAL 과 시간이 다르면 mismatched +1 이고 아무것도 바꾸지 않는다. 저장 PROVISIONAL 이고 이번 판정이 FINAL 이면 FINALIZE 를 한 번 하고, 차이(새 시간 − 저장 시간)가 0 이 아니면 ACCRUAL 1행(키 accrual-final:체크id, 음수 가능, written +1). 저장 PROVISIONAL 이고 이번에도 PROVISIONAL 이면 아무것도 하지 않는다(설계 §9 — PROVISIONAL 은 확정 전에 다시 쓰지 않는다).
- written 은 쓴 ACCRUAL 행 수다(0시간 행은 세지 않는다). 공휴일은 한 실행 안에서 해마다 한 번만 묻는다(memoHolidays).

```ts
import type { PoolClient } from 'pg';
import { fetchKoreanHolidays } from '@/lib/holidays/koreanHolidays';
import { isJudgedGrant } from '@/lib/hr/leaveAttendanceGrants';
import { LEAVE_ATTENDANCE_EFFECTIVE_FROM, type AttendanceInput } from '@/lib/hr/leaveAttendanceRate';
import { getPool } from '@/server/db/pool';
import { withRequest } from '@/server/db/withRequest';
import { lockAttendance } from '@/server/hr/w4/schema';
import { todayKst } from '@/server/time/kstDate';
import { attendanceRange, type EmployeeAttendance, type HolidayFetcher, readEmployeeAttendance } from './attendanceInput';
import { readLeaveEmployees, withCompanyWide } from './employees';
import { employeeGrants, employeeJudgements } from './grants';
import { readLeaveSettings } from './settings';
import { type PendingLeave, snapshotRow, snapshotValues } from './snapshot';

/** 출근율 판정이 꺼져 있다는 시행일 값(leaveAttendanceRate.ts:7). 이 동안 부여하면 결근자에게 법보다 더 주므로 쓰지 않는다(SPEC §0) */
const ATTENDANCE_RULE_OFF = '9999-12-31';

export interface CompanyAccrualResult {
  kind: 'DONE' | 'SKIPPED' | 'SKIPPED_ATTENDANCE_OFF';
  written: number;
  mismatched: number;
  expired_active: number;
}

export interface AccrualSummary {
  companies: number;
  written: number;
  mismatched: number;
  skipped: number;
  skipped_attendance_off: number;
  expired_active: number;
  errors: number;
}

const empty = (kind: CompanyAccrualResult['kind']): CompanyAccrualResult => ({ kind, written: 0, mismatched: 0, expired_active: 0 });

const NO_ATTENDANCE: AttendanceInput = { days: {}, basisHistory: [], firstPunchDate: null };
/** 판정 스냅샷 열 14개(0074). 값 순서는 snapshot.ts snapshotValues 와 같다 */
const COLS = `basis, grant_date, expire_date, granted_hours, status, reason, period_start, scheduled_days, excluded_days,
    attended_days, perfect_months, absent_dates, flags, effective_from`;
const INSERT_CHECK = `INSERT INTO app.leave_entitlement_check (company_id, branch_id, employee_id, leave_policy_id, ${COLS})
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16::date[], $17::text[], $18)
  ON CONFLICT (company_id, employee_id, leave_policy_id, grant_date) WHERE cancelled_at IS NULL DO NOTHING RETURNING id`;
const INSERT_ACCRUAL = `INSERT INTO app.leave_ledger (company_id, branch_id, employee_id, leave_policy_id, event_date, units,
    event_type, source_type, source_id, idempotency_key) VALUES ($1, $2, $3, $4, $5, $6, 'ACCRUAL', 'ENTITLEMENT_CHECK', $7, $8)`;
const STORED = `SELECT id, status, granted_hours FROM app.leave_entitlement_check
  WHERE company_id = $1 AND employee_id = $2 AND leave_policy_id = $3 AND grant_date = $4 AND cancelled_at IS NULL`;
/** PROVISIONAL 을 FINAL 로 올리는 한 번뿐인 갱신(SPEC §9 create-only) */
const FINALIZE = `UPDATE app.leave_entitlement_check SET (${COLS})
  = ($3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::date[], $15::text[], $16)
  WHERE company_id = $1 AND id = $2 AND status = 'PROVISIONAL' RETURNING id`;
/** 판정 기간과 겹칠 수 있는 승인 대기 휴가(SPEC §9 확정 조건 3) */
const PENDING = `SELECT to_char(starts_on, 'YYYY-MM-DD') AS starts_on, to_char(ends_on, 'YYYY-MM-DD') AS ends_on
  FROM app.leave_request WHERE company_id = $1 AND employee_id = $2 AND status = 'SUBMITTED' AND cancelled_at IS NULL
    AND starts_on < $4::date AND ends_on >= $3::date`;

/** 한 실행 안에서 해마다 공휴일을 한 번만 묻는다 */
function memoHolidays(fetcher: HolidayFetcher): HolidayFetcher {
  const cache = new Map<number, ReturnType<HolidayFetcher>>();
  return (year) => {
    const hit = cache.get(year);
    if (hit) return hit;
    const p = fetcher(year);
    cache.set(year, p);
    return p;
  };
}

/** 한 회사의 오늘(KST)까지 생긴 법정 부여를 판정해 한 번만 쓴다(SPEC §2, leave-attendance-80 SPEC §9). effectiveFrom·holidays 는 시험만 바꾼다 */
export async function writeCompanyAccruals(
  client: PoolClient,
  companyId: string,
  today: string,
  effectiveFrom: string = LEAVE_ATTENDANCE_EFFECTIVE_FROM,
  holidays: HolidayFetcher = fetchKoreanHolidays,
): Promise<CompanyAccrualResult> {
  await lockAttendance(client, companyId);
  const settings = await readLeaveSettings(client, companyId);
  if (settings.mode === 'OFF') return empty('SKIPPED');
  if (effectiveFrom === ATTENDANCE_RULE_OFF) return empty('SKIPPED_ATTENDANCE_OFF');
  const { annual, monthly } = settings.policies;
  if (annual === null || monthly === null) return empty('SKIPPED');
  const result = empty('DONE');
  const fetchYear = memoHolidays(holidays);
  // ponytail: 회사 하나를 한 트랜잭션으로 돈다. 직원이 수천 명이면 직원 단위로 나눈다(SPEC §11)
  // ponytail: 판정 대상 직원마다 26개월 근태를 매일 다시 읽는다. 느려지면 PROVISIONAL 부여가 있는 직원만 읽는다
  await withCompanyWide(client, async () => {
    for (const emp of await readLeaveEmployees(client, companyId, { statuses: ['ACTIVE', 'LEAVE'] })) {
      if (emp.status === 'ACTIVE' && emp.last_day !== null && emp.last_day < today) {
        result.expired_active += 1;
        continue;
      }
      let att: EmployeeAttendance | null = null;
      let pending: PendingLeave[] = [];
      if (employeeGrants(emp, settings.mode, today).some((g) => isJudgedGrant(g, effectiveFrom))) {
        const range = attendanceRange(today);
        att = await readEmployeeAttendance(client, companyId, emp.id, range, settings.basis_history, fetchYear);
        pending = (await client.query<PendingLeave>(PENDING, [companyId, emp.id, range.from, range.to])).rows;
      }
      const attendance = { input: att?.input ?? NO_ATTENDANCE, today, effectiveFrom };
      for (const j of employeeJudgements(emp, settings.mode, today, attendance)) {
        const policyId = j.source.bucket === 'MONTHLY' ? monthly : annual;
        const row = snapshotRow(j, today, effectiveFrom, att?.flags ?? [], pending);
        const values = snapshotValues(row);
        const ins = await client.query<{ id: string }>(INSERT_CHECK, [companyId, emp.branch_id, emp.id, policyId, ...values]);
        const checkId = ins.rows[0]?.id;
        if (checkId) {
          if (row.granted_hours > 0) {
            await client.query(INSERT_ACCRUAL,
              [companyId, emp.branch_id, emp.id, policyId, row.grant_date, row.granted_hours, checkId, `accrual:${checkId}`]);
            result.written += 1;
          }
          continue;
        }
        const stored = (await client.query<{ id: string; status: string; granted_hours: number }>(STORED,
          [companyId, emp.id, policyId, row.grant_date])).rows[0];
        if (!stored || (stored.status === 'FINAL' && stored.granted_hours !== row.granted_hours)) {
          result.mismatched += 1;
        } else if (stored.status === 'PROVISIONAL' && row.status === 'FINAL') {
          const upd = await client.query(FINALIZE, [companyId, stored.id, ...values]);
          const delta = row.granted_hours - stored.granted_hours;
          if (upd.rowCount === 1 && delta !== 0) {
            await client.query(INSERT_ACCRUAL,
              [companyId, emp.branch_id, emp.id, policyId, row.grant_date, delta, stored.id, `accrual-final:${stored.id}`]);
            result.written += 1;
          }
        }
      }
    }
  });
  return result;
}

/** leave_accrual_route 의 회사마다 그 실행 계정으로 돈다(renewal.ts:13-25 모양). 한 회사가 실패해도 다음 회사를 돈다 */
export async function runLeaveAccrual(
  today: string = todayKst(),
  effectiveFrom: string = LEAVE_ATTENDANCE_EFFECTIVE_FROM,
  holidays: HolidayFetcher = fetchKoreanHolidays,
): Promise<AccrualSummary> {
  const { rows } = await getPool().query<{ company_id: string; actor_member_id: string }>(
    'SELECT company_id, actor_member_id FROM app.leave_accrual_route ORDER BY company_id LIMIT 1000');
  const summary: AccrualSummary = {
    companies: rows.length, written: 0, mismatched: 0, skipped: 0, skipped_attendance_off: 0, expired_active: 0, errors: 0,
  };
  for (const route of rows) {
    try {
      const r = await withRequest({ user_id: route.actor_member_id, companyId: route.company_id },
        (client) => writeCompanyAccruals(client, route.company_id, today, effectiveFrom, holidays));
      summary.written += r.written;
      summary.mismatched += r.mismatched;
      summary.expired_active += r.expired_active;
      if (r.kind === 'SKIPPED') summary.skipped += 1;
      if (r.kind === 'SKIPPED_ATTENDANCE_OFF') summary.skipped_attendance_off += 1;
    } catch (err: unknown) {
      summary.errors += 1;
      console.error('[leave-accrual] company failed', { code: (err as { code?: string } | null)?.code });
    }
  }
  return summary;
}
```

### §6 src/server/hr/leave/balance.ts — 다섯 곳만 바꾼다(③ 뒤 183줄 → 186줄)

C1. :19 GrantView 의 `  status: 'FINAL' | 'PROJECTED'; mismatch: boolean;` 를 아래 한 줄로 바꾼다.

```ts
  status: 'FINAL' | 'PROVISIONAL' | 'PROJECTED'; reason: string | null; mismatch: boolean;
```

C2. :33 `interface CheckRow { leave_policy_id: string; basis: string; grant_date: string; expire_date: string; granted_hours: number }` 한 줄을 아래 네 줄로 바꾼다.

```ts
interface CheckRow {
  leave_policy_id: string; basis: string; grant_date: string; expire_date: string; granted_hours: number;
  status: 'FINAL' | 'PROVISIONAL'; reason: string | null;
}
```

C3. checks SELECT 의 :76(C2 뒤 :79) `        to_char(expire_date, 'YYYY-MM-DD') AS expire_date, granted_hours` 를 아래 한 줄로 바꾼다.

```ts
        to_char(expire_date, 'YYYY-MM-DD') AS expire_date, granted_hours, status, reason
```

C4. 저장 행을 넣는 grants.push 의 :105-106(C2 뒤 :108-109) 두 줄

```ts
          bucket, grant_date: c.grant_date, expire_date: c.expire_date, hours: c.granted_hours,
          basis: c.basis, status: 'FINAL', mismatch: !match || grantHours(match) !== c.granted_hours,
```

   을 아래 두 줄로 바꾼다(0 부여 FINAL 행은 판정 뒤 부여가 없어 0 과 같으면 mismatch 아님, PROVISIONAL 행은 확정 전이라 mismatch 아님).

```ts
          bucket, grant_date: c.grant_date, expire_date: c.expire_date, hours: c.granted_hours, basis: c.basis,
          status: c.status, reason: c.reason, mismatch: c.status === 'FINAL' && (match ? grantHours(match) : 0) !== c.granted_hours,
```

C5. PROJECTED 행의 :117(C2 뒤 :120) `              basis: g.basis, status: 'PROJECTED', mismatch: false,` 를 아래 한 줄로 바꾼다.

```ts
              basis: g.basis, status: 'PROJECTED', reason: null, mismatch: false,
```

- 저장 행(FINAL·PROVISIONAL)의 시간은 지금처럼 c.granted_hours 로 센다(발생 크론이 쓴 ACCRUAL 과 같다). 그 밖의 줄과 호출부 세 곳(src/app/api/v2/hr/leave-balance/route.ts:17, src/app/api/v2/hr/me/leave-balance/route.ts:18, src/server/hr/leave/requestRules.ts:44)은 고치지 않는다.

### §7 확인·보고·커밋

- verify 를 포그라운드로 한 번에 돌린다(WSL Postgres 는 떠 있다). 하나라도 실패하면 고친 뒤 처음부터 다시 돌린다.
- REPORT_PGR161-LA4.md 에 쓴다: ① §1 시험을 §2~§6 전에 돌렸을 때의 실패 수(두 파일 모두 실패 예상) ② verify 명령마다 마지막 요약 줄 ③ `wc -l` 로 src 의 owns 다섯 파일 줄 수(snapshot.ts·snapshot.test.ts·accrual.ts 는 199 이하, grants.ts 37·balance.ts 186 예상)와 `grep -n SKIPPED_ATTENDANCE_OFF src/server/hr/leave/accrual.ts` 결과 ④ 남은 막음 — 아래 표를 그대로 옮겨 적는다.

| 파일:줄 | 막음 | 기다리는 기능 |
|---|---|---|
| src/lib/hr/leaveAttendanceRate.ts:7 | 시행일 '9999-12-31' — 판정도 스냅샷도 쓰지 않는다 | 시행일 상수 계약(사장님 날짜) |
| src/server/hr/leave/accrual.ts:80 | SKIPPED_ATTENDANCE_OFF — 발생 크론이 쓰지 않는다 | 시행일 상수 |
| src/server/hr/leave/saveSettings.ts:34-35 | 409 ATTENDANCE_RULE_REQUIRED — 방식 켜기 막음 | 시행일 상수 |
| src/server/hr/leave/requestRules.ts:44 | 막음 아님 — 상수를 바꾸면 승인 트랜잭션 안에서 근태·공휴일을 읽는다(설계 SPEC.md:125·:256-259 는 스냅샷 ID 읽기만) | 시행일 상수 계약에서 스냅샷 읽기로 바꾼다(G1 파일이라 이 계약 밖) |
| src/server/hr/leave/accrual.ts:119 | PROVISIONAL 행은 보류 사유가 풀릴 때까지 그대로 남는다(이 분기만 FINAL 로 올린다) — 재산정·30일 경고 없음 | ⑤ 재산정(설계 SPEC.md:254-255) |

- 아래 커밋을 한 번 한다(owns 일곱 파일 + REPORT, PLAN.md 제외). 커밋 훅(lint-staged)이 끝날 때까지 기다린다:

git commit -m "feat(hr): PGR161 연차 판정 스냅샷 — 0074 판정 열·FINAL 불변, 발생 크론 PROVISIONAL/FINAL, 잔여 status·reason"

## 허용

- §1 시험 두 파일·§2 마이그레이션·§3 모듈 새로 만들기, §5 파일 전체 바꾸기, §4·§6 의 적힌 줄 편집, REPORT 쓰기, §7 의 커밋 한 번.

## 금지

- 0074 를 운영 DB 에 적용하는 것 금지 — 0073·0074 의 운영 적용은 사장님 승인 사항이라 이 계약 범위 밖이다. scripts/db/migrate.mjs 를 운영 DATABASE_URL 로 실행하는 것 금지. 시험용 WSL Postgres 만 쓴다.
- FINAL 행의 시간·판정 열을 바꾸는 것 금지(0074 가드). 가드를 끄거나 우회하는 SECURITY DEFINER 함수·session_replication_role·트리거 비활성화 금지.
- ACCRUAL 원장 행의 DELETE·UPDATE 금지(0001_init.sql:4269 append_only_leave). 차이는 새 행(키 accrual-final:체크id)으로만 더한다.
- db/migrations/0073_leave_accrual.sql 수정 금지(이미 적용된 마이그레이션). 0074 의 열 이름·제약 이름·트리거 이름을 바꾸는 것 금지.
- src/server/hr/leave/accrual.ts 의 SKIPPED_ATTENDANCE_OFF 분기(지금 :51, 바꾼 뒤 :80) 삭제·우회 금지. src/lib/hr/leaveAttendanceRate.ts:7 '9999-12-31'·src/server/hr/leave/saveSettings.ts:34-35 수정 금지.
- 법보다 더 주는 대체 금지: 0시간 행에 ACCRUAL 을 쓰는 것, 0 부여를 법정 시간으로 바꾸는 분기, DATA_ERROR·HOLIDAYS_UNAVAILABLE·PENDING_LEAVE 일 때 판정 없이 법정 시간을 주는 분기 금지. 이 세 경고가 있으면 확정(FINAL)하지 않는다 — 부여는 막지 않고 PROVISIONAL 로 둔다.
- 확정 전 PROVISIONAL 행을 다시 쓰는 것 금지(설계 §9 — FINALIZE 는 PROVISIONAL 에서 FINAL 로 한 번만). 저장 FINAL 과 다르면 mismatched 로 세기만 하고 고치지 않는다.
- ③ 의 파일(src/lib/hr/leaveAttendanceGrants.ts, src/server/hr/leave/attendanceInput.ts, 그 시험 세 파일)과 G1·G2 파일(transition·cancel 라우트, hr_approval_hr2.ts, requestRules.ts), src/app/api/v2/cron/leave-accrual/route.ts, tests/pg/fixtures 의 모든 파일, 기존 시험 파일 수정 금지.
- 시험 단언을 바꾸거나 지우거나 it.skip 하는 것, 시험 순서 바꾸기 금지. 기능 삭제·503 대체 금지. vi.mock 으로 readEmployeeAttendance·snapshotRow·readLeaveSettings 를 바꾸는 것 금지.
- `as any` 금지. `--no-verify` 금지. t 라는 이름의 함수 금지(scripts/check_i18n.js 동적 검사). 새 코드에 `userId`·`companyCode`·`createdAt`·`updatedAt`·`isDeleted` 식별자 금지(eslint.config.mjs:41-63, scripts/harness/lint-flat.mjs:8 경고 상한). src 에 `.toISOString()` 금지.
- 운영 DB·push 금지. owns 밖 파일 수정 금지. PLAN.md:1 수정 금지. BOM 금지. 파일은 편집 도구로 UTF-8·LF 로 만든다(셸 리다이렉트 금지).
