---
intent: "PGR172-LVSRV3: 연차 서버 정리 3 — 완성점검 M15(연차 계산 시험 주입을 LeaveRuntime 객체 하나로: 부여 실행의 위치 인자 effectiveFrom·holidays 를 객체로, 제출·승인 판정 bucketFor 가 주입을 받게), M16(판정 스냅샷 열 14개의 이름과 값 순서를 snapshot.ts 한 곳에서 만들고, accrual.ts 의 '9999-12-31' 을 lib 상수로), 그리고 PGR171 검수 보정 1건(엔진 잔여 JOIN 의 지점 조건이 빠진 것 되살리기)"
risk: medium
owns:
  - src/server/hr/leave/balance.ts
  - src/server/hr/leave/accrual.ts
  - src/server/hr/leave/requestRules.ts
  - src/server/hr/leave/snapshot.ts
  - src/server/hr/leave/snapshot.test.ts
  - tests/pg/pg_leave_accrual_cron.test.ts
  - tests/pg/pg_leave_holiday_lock.test.ts
  - tests/pg/pg_leave_judgement_snapshot.test.ts
  - src/server/hr/leave/ledgerBalances.ts
  - tests/pg/pg_leave_balance.test.ts
  - tests/pg/pg_leave_accrual_closing.test.ts
  - REPORT_PGR172-LVSRV3.md
owns_source: "클로드 확인(레인 lane/pgr169-lvsrv, PGR169·PGR171 뒤에 돈다 — 줄 번호는 134dd3c1 기준이라 줄 텍스트로 찾는다, 11-21). M15: src/server/hr/leave/balance.ts:28-29 JudgeOptions(effectiveFrom?, holidays?: HolidayFetcher), :46 opts: JudgeOptions = {} (JudgeOptions 는 이 두 곳뿐). src/server/hr/leave/accrual.ts:71-77 writeCompanyAccruals(client, companyId, today, effectiveFrom?, holidays = fetchKoreanHolidays), :80 eff, :86 memoHolidays(holidays), :137-141 runLeaveAccrual(today = todayKst(), effectiveFrom?, holidays = fetchKoreanHolidays), :145 prefetchLeaveHolidays(today, holidays), :152 writeCompanyAccruals(client, route.company_id, today, effectiveFrom, fetchYear). 운영 호출 src/app/api/v2/cron/leave-accrual/route.ts:13 runLeaveAccrual() (인자 없음 — 그대로). requestRules.ts:56-57 bucketFor 가 readLeaveBalance(..., todayKst(), { holidays: cachedLeaveHolidays }) 고정 — 주입을 못 받는다. 호출 사슬: hr_approval_hr2.ts:44 afterTransition → afterLeaveTransition(4인자) → assertSubmittable/applyApproval → bucketFor, 본인 신청 src/app/api/v2/hr/me/leave-requests/route.ts:32 assertSubmittable(3인자). HolidayFetcher 형은 attendanceInput.ts:11. 시험 호출(바꿀 줄): tests/pg/pg_leave_accrual_cron.test.ts:29·:71·:123·:132, tests/pg/pg_leave_holiday_lock.test.ts:75, tests/pg/pg_leave_judgement_snapshot.test.ts:32·:126. 주입을 안 넘기는 readLeaveBalance 호출(라우트 2곳·시험 4곳)은 그대로. M16: accrual.ts:39-41 COLS(주석+2줄), :42 INSERT_CHECK·:50 FINALIZE 가 ${COLS} 사용, snapshot.ts:47-51 snapshotValues(같은 14개 순서), 시험 snapshot.test.ts:57-60 이 순서를 단언. accrual.ts:17 ATTENDANCE_RULE_OFF = '9999-12-31', 같은 뜻 상수 src/lib/hr/leaveAttendanceRate.ts:7 LEAVE_ATTENDANCE_EFFECTIVE_FROM. 보정(PGR171 검수): 커밋 724454d9 의 src/server/hr/leave/ledgerBalances.ts:19-20 JOIN 에서 옛 라우트(134dd3c1 src/app/api/v2/engines/attendance/leave-balances/route.ts:15-17)의 'AND e.branch_id IS NOT DISTINCT FROM l.branch_id' 가 빠졌다. 원인은 PGR171 시험(tests/pg/pg_leave_balance.test.ts 끝 PGR171 블록)이 원장 행을 지점 NULL 로 시드했는데 seedLeaveEmployee(tests/pg/fixtures/pg_leave_accrual_fixture.ts:28-34)는 회사 A 직원을 branchAId 에 넣기 때문(클로드 계약 실수). 시험 블록 안 seedAccrual(e, '2025-04-15', 8, null)·seedLedger(... branchId: null ...)·INSERT 의 VALUES ($1, NULL, ...) 세 곳."
tests_checked:
  - "src/server/hr/leave/snapshot.test.ts:57-60 — snapshotValues 14개 순서. 값 그대로 통과해야 한다"
  - "src/lib/hr/leaveAttendanceGrants.test.ts:176 — LEAVE_ATTENDANCE_EFFECTIVE_FROM 이 '9999-12-31'. 그대로"
  - "tests/pg/pg_leave_holiday_lock.test.ts:46-62 — 주입 없는 제출은 지금처럼 캐시(cachedLeaveHolidays)를 쓴다. 기본값이 그대로라 통과"
  - "tests/pg/pg_leave_attendance_input.test.ts:45-46·tests/pg/pg_leave_judgement_snapshot.test.ts:102-103 — readLeaveBalance 에 { effectiveFrom, holidays } 객체를 넘김. 모양 그대로라 바꾸지 않는다"
verify: npx vitest run src/server/hr/leave/snapshot.test.ts src/server/hr/leave/grants.test.ts src/lib/hr/leaveAttendanceGrants.test.ts && npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_holiday_lock.test.ts tests/pg/pg_leave_accrual_cron.test.ts tests/pg/pg_leave_judgement_snapshot.test.ts tests/pg/pg_leave_attendance_input.test.ts tests/pg/pg_leave_accrual_closing.test.ts tests/pg/pg_leave_balance.test.ts tests/pg/pgr5_attendance_flow.test.ts tests/pg/pg_leave_request_rules.test.ts tests/pg/pg_leave_self_requests.test.ts && npx tsc --noEmit -p tsconfig.json && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && npm run lint
attempt: 2
prior_failure:
  - "1차: §0~§6 은 다 했지만 PGR169 가 새로 만든 tests/pg/pg_leave_accrual_closing.test.ts:23 이 writeCompanyAccruals 를 위치 인자(today, ON, okFetcher)로 불러 PG 2건 실패, owns 밖이라 커밋 없이 멈춤(옳게 멈춤 — 클로드 호출부 조사 누락)"
open:
  - none
---

# PGR172-LVSRV3 — 시험 주입 LeaveRuntime 하나로(M15)·스냅샷 열 순서 한 곳(M16)

## 할 일

### 2차 시도 — 먼저 읽는다

작업 트리에는 1차 시도가 고친 §0~§6 변경과 REPORT_PGR172-LVSRV3.md 가 커밋되지 않은 채 남아 있다. 그 변경을 되돌리거나 다시 쓰지 말고, 아래 §6b 한 줄만 더 고친 뒤 verify 전체를 다시 돌리고, 통과하면 한 번 커밋한다. 1차 변경이 아래 절과 다른 곳이 있으면 고치지 말고 REPORT 에 파일:줄로 적는다.

### §6b `tests/pg/pg_leave_accrual_closing.test.ts:23`

`writeCompanyAccruals(c, env.seed.companyAId, today, ON, okFetcher)` → `writeCompanyAccruals(c, env.seed.companyAId, today, { effectiveFrom: ON, holidays: okFetcher })`. 이 파일의 다른 줄은 그대로.

줄 번호는 134dd3c1 기준이다. 이 레인에는 PGR169·PGR171 이 먼저 들어가 줄이 밀렸으니 반드시 줄 텍스트로 찾는다. 적지 않은 줄은 그대로 둔다.

### §0 PGR171 보정 — 엔진 잔여 JOIN 지점 조건 되살리기

1. `tests/pg/pg_leave_balance.test.ts` 의 `it('PGR171 취소된 원장 행은 ...` 블록 안에서만 세 곳을 바꾼다(단언·기대값은 그대로).
   - `await seedAccrual(e, '2025-04-15', 8, null);` → `await seedAccrual(e, '2025-04-15', 8, env.seed.branchAId);`
   - 그 아래 seedLedger 의 `branchId: null, sourceType: 'LEAVE_REQUEST' });` → `branchId: env.seed.branchAId, sourceType: 'LEAVE_REQUEST' });`
   - INSERT 의 `VALUES ($1, NULL, $2, $3, '2025-05-02', -2, 'ADJUST', 'HR_ADJUST', $4, $5, '시험 조정', now(), $6, '시험 취소')` → `VALUES ($1, $7, $2, $3, '2025-05-02', -2, 'ADJUST', 'HR_ADJUST', $4, $5, '시험 조정', now(), $6, '시험 취소')`, 그 인자 배열 끝 `env.seed.memberAId]);` → `env.seed.memberAId, env.seed.branchAId]);`
2. `src/server/hr/leave/ledgerBalances.ts` — `       ON e.company_id = l.company_id AND e.id = l.employee_id` 줄 바로 아래에 `       AND e.branch_id IS NOT DISTINCT FROM l.branch_id` 한 줄을 되살린다(옛 라우트 글자 그대로). 다른 줄은 그대로.

### §1 실패하는 시험 먼저

1. `tests/pg/pg_leave_holiday_lock.test.ts` — 파일 마지막 줄 `});`(describe 닫기) 바로 위에 아래 블록을 넣는다.

```ts
  it('PGR172 제출 판정도 LeaveRuntime 주입을 받는다(완성점검 M15) — 캐시가 비어도 주입한 공휴일로 통과, 네트워크 0번', async () => {
    process.env.DATA_GO_KR_HOLIDAY_KEY = 'test-key';
    const net = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network'));
    const fake = vi.fn(async (y: number) => ({ success: true, holidays: [{ date: `${y}-01-01`, isHoliday: true }] }));
    const id = await submitted();
    await expect(inRequest(env, (c) => afterLeaveTransition(c, env.seed.companyAId, id, 'SUBMITTED', { holidays: fake })))
      .resolves.toBeUndefined();
    expect(fake).toHaveBeenCalled();
    expect(net).not.toHaveBeenCalled();
  });
```

2. `src/server/hr/leave/snapshot.test.ts` — `./snapshot` import 줄에 `SNAPSHOT_COLS` 를 더한다(있는 이름은 그대로). 파일 맨 끝에 아래 블록을 붙인다.

```ts
describe('PGR172 스냅샷 열 이름과 값 순서는 한 곳(완성점검 M16)', () => {
  it('SNAPSHOT_COLS 는 0074 열 14개를 snapshotValues 와 같은 순서로 적는다', () => {
    expect(SNAPSHOT_COLS).toBe('basis, grant_date, expire_date, granted_hours, status, reason, period_start, scheduled_days, '
      + 'excluded_days, attended_days, perfect_months, absent_dates, flags, effective_from');
  });
});
```

고치기 전에는 1번이 503 LEAVE_HOLIDAYS_UNAVAILABLE 로, 2번이 import 에서 실패해야 한다.

### §2 M15 — `src/server/hr/leave/balance.ts`

`/** 시험만 바꾼다: 시행일(기본 = 회사 started_on, settings.ts judgementStart)과 공휴일 조회 */` 와 그 아래 `export interface JudgeOptions { effectiveFrom?: string; holidays?: HolidayFetcher }` 두 줄을 아래 두 줄로 바꾼다.

```ts
/** 연차 계산 주입은 이 모양 하나(완성점검 M15): 시행일(기본 = 회사 started_on, settings.ts judgementStart)과 공휴일 조회. 시험만 바꾼다 */
export interface LeaveRuntime { effectiveFrom?: string; holidays?: HolidayFetcher }
```

readLeaveBalance 서명의 `opts: JudgeOptions = {},` 를 `opts: LeaveRuntime = {},` 로 바꾼다. 다른 줄은 그대로.

### §3 M15 — `src/server/hr/leave/accrual.ts`

- import 에 `import type { LeaveRuntime } from './balance';` 를 `./attendanceInput` import 줄 바로 위에 더한다. `./attendanceInput` import 줄의 `type HolidayFetcher, ` 는 더 쓰이지 않으면 지운다(tsc·lint 가 판정).
- writeCompanyAccruals 서명의 `  effectiveFrom?: string,` 와 `  holidays: HolidayFetcher = fetchKoreanHolidays,` 두 줄을 `  rt: LeaveRuntime = {},` 한 줄로 바꾼다.
- 그 함수 안 `const eff = effectiveFrom ?? judgementStart(settings);` → `const eff = rt.effectiveFrom ?? judgementStart(settings);`
- `const fetchYear = memoHolidays(holidays);` → `const fetchYear = memoHolidays(rt.holidays ?? fetchKoreanHolidays);`
- 선언 위 주석의 `effectiveFrom(기본 = 회사 started_on)·holidays 는 시험만 바꾼다` 를 `rt(LeaveRuntime: effectiveFrom 기본 = 회사 started_on, holidays 기본 = fetchKoreanHolidays)는 시험만 바꾼다` 로 바꾼다.
- runLeaveAccrual 서명의 `  effectiveFrom?: string,` 와 `  holidays: HolidayFetcher = fetchKoreanHolidays,` 두 줄을 `  rt: LeaveRuntime = {},` 한 줄로 바꾼다.
- `const fetchYear = await prefetchLeaveHolidays(today, holidays);` → `const fetchYear = await prefetchLeaveHolidays(today, rt.holidays ?? fetchKoreanHolidays);`
- `(client) => writeCompanyAccruals(client, route.company_id, today, effectiveFrom, fetchYear));` → `(client) => writeCompanyAccruals(client, route.company_id, today, { effectiveFrom: rt.effectiveFrom, holidays: fetchYear }));`

### §4 M15 — `src/server/hr/leave/requestRules.ts`

- `import { type BucketBalance, readLeaveBalance } from './balance';` → `import { type BucketBalance, type LeaveRuntime, readLeaveBalance } from './balance';`
- `const insufficient = () => ...` 줄 바로 아래에 한 줄: `const LIVE: LeaveRuntime = { holidays: cachedLeaveHolidays };`
- bucketFor 서명 끝 `bucket: Bucket): Promise<BucketBalance> {` → `bucket: Bucket, rt: LeaveRuntime): Promise<BucketBalance> {`, 그 안 `todayKst(), { holidays: cachedLeaveHolidays });` → `todayKst(), rt);`
- assertSubmittable 서명 `req: LeaveRow): Promise<void> {` → `req: LeaveRow, rt: LeaveRuntime = LIVE): Promise<void> {`, 그 안 `bucketFor(client, companyId, req, bucket);` → `bucketFor(client, companyId, req, bucket, rt);`
- applyApproval 도 같은 두 가지(서명에 `rt: LeaveRuntime = LIVE`, bucketFor 에 `rt`).
- afterLeaveTransition 서명 `id: string, to: string): Promise<void> {` → `id: string, to: string, rt: LeaveRuntime = LIVE): Promise<void> {`, 그 안 `await assertSubmittable(client, companyId, req);` → `await assertSubmittable(client, companyId, req, rt);`, `else await applyApproval(client, companyId, req);` → `else await applyApproval(client, companyId, req, rt);`
- 운영 호출부(hr_approval_hr2.ts:44, me/leave-requests/route.ts:32)는 바꾸지 않는다 — 기본값 LIVE 가 지금과 같다.

### §5 M15 — 시험 호출 줄 (단언·기대값은 그대로, 인자 모양만)

- `tests/pg/pg_leave_accrual_cron.test.ts:29` `writeCompanyAccruals(c, env.seed.companyAId, today, eff)` → `writeCompanyAccruals(c, env.seed.companyAId, today, { effectiveFrom: eff })`
- `:71` `writeCompanyAccruals(c, env.seed.companyBId, '2026-01-01', ON)` → `writeCompanyAccruals(c, env.seed.companyBId, '2026-01-01', { effectiveFrom: ON })`
- `:123` `writeCompanyAccruals(c, env.seed.companyBId, '2026-02-01', ON)` → `writeCompanyAccruals(c, env.seed.companyBId, '2026-02-01', { effectiveFrom: ON })`
- `:132` `runLeaveAccrual('2026-02-05', ON)` → `runLeaveAccrual('2026-02-05', { effectiveFrom: ON })`
- `tests/pg/pg_leave_holiday_lock.test.ts:75` `runLeaveAccrual('2025-04-16', '2000-01-01', fake)` → `runLeaveAccrual('2025-04-16', { effectiveFrom: '2000-01-01', holidays: fake })`
- `tests/pg/pg_leave_judgement_snapshot.test.ts:32` `writeCompanyAccruals(c, env.seed.companyAId, today, eff, holidays)` → `writeCompanyAccruals(c, env.seed.companyAId, today, { effectiveFrom: eff, holidays })`
- `:126` `writeCompanyAccruals(c, B, '2025-04-16', ON, okFetcher)` → `writeCompanyAccruals(c, B, '2025-04-16', { effectiveFrom: ON, holidays: okFetcher })`

### §6 M16 — `src/server/hr/leave/snapshot.ts`·`accrual.ts`

snapshot.ts 의 `/** INSERT·UPDATE 값 14개(열 순서는 accrual.ts COLS) */` 와 snapshotValues 함수 전체(4줄)를 아래로 바꾼다.

```ts
/** 판정 스냅샷 열 14개(0074) — INSERT·UPDATE 의 열 이름과 값 순서를 이 목록 하나에서 만든다(완성점검 M16) */
const SNAPSHOT_KEYS = ['basis', 'grant_date', 'expire_date', 'granted_hours', 'status', 'reason', 'period_start', 'scheduled_days',
  'excluded_days', 'attended_days', 'perfect_months', 'absent_dates', 'flags', 'effective_from'] as const satisfies readonly (keyof SnapshotRow)[];
export const SNAPSHOT_COLS = SNAPSHOT_KEYS.join(', ');
export function snapshotValues(s: SnapshotRow): unknown[] {
  return SNAPSHOT_KEYS.map((k) => s[k]);
}
```

accrual.ts:
- `/** 판정 스냅샷 열 14개(0074). 값 순서는 snapshot.ts snapshotValues 와 같다 */` 주석과 `const COLS = ...` 두 줄(모두 3줄)을 지운다.
- `./snapshot` import 에 `SNAPSHOT_COLS` 를 더한다.
- INSERT_CHECK 와 FINALIZE 의 `${COLS}` 를 `${SNAPSHOT_COLS}` 로 바꾼다(두 곳).
- `const ATTENDANCE_RULE_OFF = '9999-12-31';` → `const ATTENDANCE_RULE_OFF = LEAVE_ATTENDANCE_EFFECTIVE_FROM;` 그리고 `import type { AttendanceInput } from '@/lib/hr/leaveAttendanceRate';` 를 `import { type AttendanceInput, LEAVE_ATTENDANCE_EFFECTIVE_FROM } from '@/lib/hr/leaveAttendanceRate';` 로 바꾼다.

### §7 REPORT

`REPORT_PGR172-LVSRV3.md` 에 바꾼 파일·줄, verify 각 명령 결과(시험 수), 아래 표를 적는다.

| 남은 것 | 파일:줄 | 기다리는 일 |
|---|---|---|
| saveLeaveSettings 의 startedOn 은 시작일 값이라 LeaveRuntime 에 넣지 않았다 | src/server/hr/leave/saveSettings.ts:32-33 | 없음(뜻이 다름) |

## 허용

- §3 의 `type HolidayFetcher` import 정리(쓰이지 않을 때만).
- `satisfies` 가 이 저장소 TypeScript 에서 오류면 `as const` 만 남기고 바로 아래에 `const _keysCheck: readonly (keyof SnapshotRow)[] = SNAPSHOT_KEYS;` 한 줄을 둔다(다른 해결 금지).
- 커밋은 verify 가 모두 통과한 뒤 한 번:

git commit -m "refactor(hr): PGR172 연차 서버 정리 3 — 시험 주입 LeaveRuntime 하나로·제출 판정 주입(M15)·스냅샷 열 순서 한 곳·9999-12-31 상수(M16)·엔진 잔여 지점 조건 보정"

## 금지

- §0·§1·§5·§6b 밖의 시험 수정, 기존 단언·기대값 변경, skip, timeout 변경.
- ledgerBalances.ts 의 §0 한 줄 외 변경(JOIN 조건을 다시 빼서 시험을 통과시키는 것 금지).
- 운영 호출부 변경: src/app/api/v2/cron/leave-accrual/route.ts:13, hr_approval_hr2.ts:44, src/app/api/v2/hr/me/leave-requests/route.ts:32, 잔여 라우트 2곳.
- snapshotRow·holdUntilClosed·판정 로직, 기본 공휴일 동작(운영은 cachedLeaveHolidays·fetchKoreanHolidays 그대로) 변경.
- saveSettings.ts·settings.ts·grants.ts·leaveAttendanceRate.ts·마이그레이션·components·hooks·src/services/leave 수정.
- `--no-verify`, `--force`, push.
