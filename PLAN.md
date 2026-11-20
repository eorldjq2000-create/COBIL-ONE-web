---
intent: "PGR148-LEAVE1: 연차 출근율 80% 판정(근로기준법 제60조①②)의 순수 계산 조각. 지금 연차 계산(src/lib/hr/leaveEntitlement.ts:89 computeLeaveGrants)은 출근율을 전혀 보지 않고 모든 직원에게 월차·연차를 준다. 날짜별 출근 분류를 받아 출근율·월 개근·판례 비례·미래 가정을 계산하는 순수 함수와, 그 결과를 부여 목록에 적용하는 함수를 새 파일로 만든다. 호출부 연결(잔여·결재·신청)은 다음 계약(③)이다. 시행일 상수가 9999-12-31 이라 배포 계약 전까지 운영 결과는 바뀌지 않는다(회귀 0)"
risk: medium
base: 489977ad
design: "A:/lanes/_drafts/design/leave-attendance-80/SPEC.md §2·§5·§6·§10·§11·§13 ①, 사장님 결정 §12-1·§12-3"
owns:
  - src/lib/hr/leaveAttendanceRate.ts
  - src/lib/hr/leaveAttendanceRate.test.ts
  - src/lib/hr/leaveAttendanceGrants.ts
  - src/lib/hr/leaveAttendanceGrants.test.ts
  - src/lib/hr/leaveEntitlement.ts
  - REPORT.md
owns_source: "클로드 확인(489977ad, 11-20 저녁). computeLeaveGrants 는 src/lib/hr/leaveEntitlement.ts:89-170 한 함수이고 끝에서 asOf 로 거른다(:168-169). LeaveGrant 는 :4-10, basis 유니온은 :9. 호출부는 src/services/leave/leaveBalance.service.ts:57·129, src/services/approval/approvalLeaveBalance.ts:31 세 곳(설계 §10 grep) — 이 계약은 호출부를 바꾸지 않는다. basis 를 switch 로 읽는 곳은 src/hooks/hr/useLeaveBalance.ts:40 formatGrantBasis 하나이고 인자가 string 이라 유니온을 넓혀도 tsc 가 깨지지 않는다(라벨은 화면 계약 ⑥). leaveTypes.ts 가 leaveEntitlement.ts 를 import 하므로(:1) 새 파일은 leaveEntitlement.ts 만 import 하고, leaveEntitlement.ts 는 새 파일을 import 하지 않는다(순환 금지). line-guard 는 200줄 넘는 파일 개수 래칫이라 새 파일·바뀐 파일 모두 199줄 이하여야 한다. 기존 시험 src/lib/hr/leaveEntitlement.test.ts(23건)는 이 계약에서 손대지 않는다"
tests_checked:
  - "src/lib/hr/leaveEntitlement.test.ts 는 computeLeaveGrants·addMonthsCivil 결과만 단언한다. computeLeaveGrants 의 동작을 바꾸지 않으므로(본문을 computeAllLeaveGrants 로 옮기고 같은 필터를 건다) 그대로 통과해야 한다. src/lib/hr/leaveTypes.test.ts 는 leaveEntitlement 의 addMonthsCivil·addDaysCivil 을 간접으로 쓴다 — 바꾸지 않는다"
verify: npx vitest run src/lib/hr/leaveAttendanceRate.test.ts src/lib/hr/leaveAttendanceGrants.test.ts && npx vitest run src/lib/hr/leaveEntitlement.test.ts src/lib/hr/leaveTypes.test.ts && npx tsc --noEmit -p tsconfig.json && node scripts/harness/line-guard.mjs && npm run lint
attempt: 1
prior_failure:
  - none
open:
  - none
---

# PGR148-LEAVE1 — 출근율 80% 순수 계산

용어(설계 §2): 날짜는 KST `YYYY-MM-DD` 문자열. S_total = 기간 안 소정근로일 수, X = 그중 EXCLUDE 인 날, S = S_total − X, A = S 중 출근으로 센 날.

## 할 일

### §1 실패하는 시험 먼저 — 새 파일 두 개

`src/lib/hr/leaveAttendanceRate.test.ts` 와 `src/lib/hr/leaveAttendanceGrants.test.ts` 를 §2·§3 구현보다 먼저 쓴다. 시험 파일 안에 아래 도우미를 둔다(두 파일 각각).

```ts
import type { AttendanceDay, AttendanceInput } from './leaveAttendanceRate';
import { addDaysCivil } from './leaveEntitlement';
function fill(days: Record<string, AttendanceDay>, from: string, toInclusive: string, day: AttendanceDay) {
  for (let d = from; d <= toInclusive; d = addDaysCivil(d, 1)) days[d] = day;
  return days;
}
const EX: AttendanceInput = { days: {}, basisHistory: [], firstPunchDate: null };
const ABSENT: AttendanceDay = { scheduled: true, leave: 'ABSENT' };
const EXCLUDE: AttendanceDay = { scheduled: true, leave: 'EXCLUDE' };
const PUNCH_FROM = (from: string) => [{ basis: 'PUNCH' as const, from, at: `${from}T00:00:00Z` }];
```

**`leaveAttendanceRate.test.ts`** — it 이름은 아래 따옴표 그대로. 따로 적지 않으면 today 는 `'2030-01-01'`.

| it 이름 | 입력 | 단언 |
|---|---|---|
| "소정일 100일 중 79일 출근이면 passed=false" | days = fill({}, '2025-01-01', '2025-01-21', {scheduled:true, leave:'ABSENT'}), basisHistory [], firstPunchDate null. tallyAttendance(input, '2025-01-01', '2025-04-11', today) | scheduledTotal 100, workdays 100, attended 79. judgeRate → toEqual({ passed: false }) |
| "80일이면 true(경계, 정수식)" | ABSENT 를 '2025-01-01'~'2025-01-20' 으로 | attended 80, judgeRate → toEqual({ passed: true }) |
| "S=0 이면 NO_WORKDAYS 이고 개근도 아니다" | '2025-01-01'~'2025-01-10' 전부 {scheduled:true, leave:'EXCLUDE'}, 기간 '2025-01-01'~'2025-01-11'(끝 미포함) | workdays 0, judgeRate → toEqual({ passed: false, reason: 'NO_WORKDAYS' }), isPerfectMonth → false |
| "PRESENT 휴가일은 PUNCH 에서 기록이 없어도 분자·분모 모두 산입" | basisHistory PUNCH_FROM('2025-01-01'), firstPunchDate '2025-01-01', days {'2025-01-01':{scheduled:true,punched:true}, '2025-01-02':{scheduled:true,leave:'PRESENT'}}, 기간 '2025-01-01'~'2025-01-03', today '2025-12-31' | scheduledTotal 2, attended 2, absentDates [] |
| "EXCLUDE 날은 분모에서 빠진다" | EX 에 '2025-01-01':{scheduled:true,leave:'EXCLUDE'}, 기간 '2025-01-01'~'2025-01-04' | scheduledTotal 3, excluded 1, workdays 2, attended 2 |
| "ABSENT 날은 EXCEPTION 에서도 결근" | '2025-01-02':{scheduled:true,leave:'ABSENT'}, 기간 '2025-01-01'~'2025-01-04' | attended 2, absentDates ['2025-01-02'] |
| "scheduled=false 인 날은 세지 않는다" | '2025-01-01':{scheduled:false}, 기간 '2025-01-01'~'2025-01-04' | scheduledTotal 2, workdays 2 |
| "X>0 이고 A≥0.8·S_total 이면 전액" | proportionalHours(120, t) 에 t = {scheduledTotal:100, excluded:10, workdays:90, attended:85, absentDates:[], projected:false, warnings:[]} | 120 |
| "X>0 이고 A<0.8·S_total 이면 ceil(full×S/S_total) 시간" | 같은 t 에 attended 75 / 그리고 {scheduledTotal:365, excluded:100, workdays:265, attended:265, …} | 108 / 88 |
| "EXCEPTION 은 기록이 없어도 출근" | EX, 기간 '2025-01-01'~'2025-01-11' | attended 10, absentDates [] |
| "PUNCH 는 기록이 없으면 결근" | PUNCH_FROM('2025-01-01'), firstPunchDate '2025-01-01', days {'2025-01-01':{scheduled:true,punched:true}}, 기간 '2025-01-01'~'2025-01-03', today '2025-12-31' | attended 1, workdays 2, absentDates ['2025-01-02'] |
| "PUNCH 전환일 전 날짜는 EXCEPTION 으로 센다" | PUNCH_FROM('2025-01-03'), firstPunchDate '2025-01-01', days 01-01·01-03 punched:true(scheduled:true), 기간 '2025-01-01'~'2025-01-05', today '2025-12-31' | attended 3, absentDates ['2025-01-04'] |
| "PUNCH 회사라도 직원 첫 기록일 전 날짜는 EXCEPTION" | PUNCH_FROM('2025-01-01'), firstPunchDate '2025-01-03', days 01-03 punched:true, 기간 '2025-01-01'~'2025-01-05', today '2025-12-31' | attended 3, absentDates ['2025-01-04'] |
| "기록 0건이면 UNVERIFIED 이고 전부 EXCEPTION" | PUNCH_FROM('2025-01-01'), firstPunchDate null, days {}, 기간 '2025-01-01'~'2025-01-05', today '2025-12-31' | attended 4, warnings toEqual(['UNVERIFIED']) |
| "같은 from 이 둘이면 at 이 늦은 항목을 쓴다" | h = [{basis:'PUNCH',from:'2025-01-01',at:'2025-01-01T09:00:00Z'},{basis:'EXCEPTION',from:'2025-01-01',at:'2025-01-01T10:00:00Z'}] | basisOn('2025-01-02', h) 'EXCEPTION', basisOn('2025-01-02', [...h].reverse()) 'EXCEPTION', basisOn('2024-12-31', h) 'EXCEPTION', basisOn('2025-01-02', [h[0]]) 'PUNCH' |
| "today 이후 소정일은 출근으로 가정(PROJECTED)" | PUNCH_FROM('2025-01-01'), firstPunchDate '2025-01-01', days 01-01 punched:true, 기간 '2025-01-01'~'2025-01-05', today '2025-01-02' | attended 3, absentDates ['2025-01-02'], projected true |
| "today 뒤라도 ABSENT 휴가는 결근" | EX 에 '2025-01-03':{scheduled:true,leave:'ABSENT'}, 기간 '2025-01-01'~'2025-01-05', today '2025-01-01' | attended 3, absentDates ['2025-01-03'], projected true |
| "기간 마지막 날이 today 이하면 projected=false" | EX, 기간 '2025-01-01'~'2025-01-05', today '2025-01-04' | projected false |
| "결근 1일이면 해당 월 미개근" | '2025-02-10':{scheduled:true,leave:'ABSENT'}, isPerfectMonth(tallyAttendance(input,'2025-02-01','2025-03-01',today)) | false |
| "그 달 전부가 EXCLUDE 면 미개근" | '2025-02-01'~'2025-02-28' EXCLUDE | false |
| "일부만 EXCLUDE 인 달은 나머지를 개근하면 개근" | '2025-02-01'~'2025-02-14' EXCLUDE | true |

**`leaveAttendanceGrants.test.ts`** — 따로 적지 않으면 joinDate `'2025-01-01'`, mode `'HIRE_DATE'`, attendance = `{ input, today: '2030-01-01', effectiveFrom: '2025-01-01' }`. LOW = `'LOW_ATTENDANCE_MONTHLY'`. 도우미 `ABS75_2025 = fill({}, '2025-01-01', '2025-03-16', {scheduled:true, leave:'ABSENT'})`(75일 결근 → A 290 / S 365, 2900 < 2920 이라 80% 미만, 결근이 든 달은 k=1·2·3).

| it 이름 | 입력 | 단언 |
|---|---|---|
| "attendance 미전달이면 computeLeaveGrants 와 같다" | joinDate '2024-07-01' 로 (HIRE_DATE,'2025-06-15'), (HIRE_DATE,'2027-03-01'), (FISCAL_JAN1,'2026-02-01') 세 경우, attendance 없음 | 각각 computeLeaveGrants({joinDate,asOf,mode}) 와 toEqual |
| "모든 날 출근이면 attendance 를 줘도 기존 결과와 같다" | 같은 세 경우에 attendance {input: EX, today '2030-01-01', effectiveFrom '2024-01-01'} | 각각 computeLeaveGrants 결과와 toEqual |
| "80% 미만이면 1주년 ANNUAL 15일이 없고, 12번째 달이 개근이면 ANNUAL 버킷 LOW_ATTENDANCE_MONTHLY 1일" | input {days: ABS75_2025, basisHistory: [], firstPunchDate: null}, asOf '2026-01-01' | toEqual([{ bucket:'ANNUAL', days:1, grantDate:'2026-01-01', expireDate:'2026-12-31', basis:LOW }]) |
| "첫 1년 1~11번째 달은 대체분에서 다시 세지 않는다" | 위와 같음(개근 달은 k=4~12 아홉 달) | 결과의 LOW 부여 days 가 1 이다(9 가 아니다) |
| "1년 미만 개근 아닌 달은 월차 미부여" | 위 input, asOf '2025-12-31' | MONTHLY 부여의 grantDate 목록 toEqual(['2025-05-01','2025-06-01','2025-07-01','2025-08-01','2025-09-01','2025-10-01','2025-11-01','2025-12-01']) |
| "2년차가 80% 미만이면 다음 주년에 개근 월수만큼 LOW_ATTENDANCE_MONTHLY, 소멸은 다음 주년 전날" | days = fill({}, '2026-01-01', '2026-03-16', ABSENT). asOf '2027-01-01' / asOf '2026-01-01' | toEqual([{ bucket:'ANNUAL', days:9, grantDate:'2027-01-01', expireDate:'2027-12-31', basis:LOW }]) / toEqual([{ bucket:'ANNUAL', days:15, grantDate:'2026-01-01', expireDate:'2026-12-31', basis:'ANNIVERSARY' }]) |
| "출근율은 넘었지만 제외일이 있어 A<0.8·S_total 이면 ANNIVERSARY 에 hours 가 비례로 붙는다" | days = fill({}, '2025-01-01', '2025-04-10', EXCLUDE), asOf '2026-01-01' | toEqual([{ bucket:'ANNUAL', days:11, hours:88, grantDate:'2026-01-01', expireDate:'2026-12-31', basis:'ANNIVERSARY' }]) |
| "기간 전부가 제외면 미발생" | '2025-01-01'~'2025-12-31' EXCLUDE, asOf '2026-01-01' | toEqual([]) |
| "FISCAL_JAN1 도 전년도 출근율을 따른다" | joinDate '2024-07-01', FISCAL_JAN1, days = fill({}, '2025-01-01', '2025-03-16', ABSENT), asOf '2026-01-01' | toEqual([{ bucket:'ANNUAL', days:7, grantDate:'2026-01-01', expireDate:'2026-12-31', basis:LOW }]) (k=12~18 일곱 달) |
| "FISCAL 비례분은 판정 없이 지금과 같다" | joinDate '2024-07-01', FISCAL_JAN1, days = fill({}, '2024-07-01', '2024-12-31', ABSENT), effectiveFrom '2024-01-01', asOf '2025-01-01' | 결과에서 basis 'FISCAL_PRORATED' 인 부여가 computeLeaveGrants 결과의 같은 부여와 toEqual(days 8) |
| "부여일이 시행일 전이면 판정 없이 지금 결과" | ABS75_2025, effectiveFrom '2026-01-02', asOf '2026-01-01' | computeLeaveGrants({joinDate,asOf,mode}) 와 toEqual |
| "시행일을 넘기지 않으면 상수 기본값이라 판정하지 않는다" | ABS75_2025, attendance 에 effectiveFrom 없음, asOf '2026-01-01' | computeLeaveGrants 결과와 toEqual, 그리고 LEAVE_ATTENDANCE_EFFECTIVE_FROM === '9999-12-31' |
| "판정 기간이 today 뒤까지 이어지면 projected=true" | EX, today '2025-06-30', asOf '2026-01-01' | toEqual([{ bucket:'ANNUAL', days:15, grantDate:'2026-01-01', expireDate:'2026-12-31', basis:'ANNIVERSARY', projected:true }]) |

### §2 새 파일 `src/lib/hr/leaveAttendanceRate.ts` (순수, import 는 `addDaysCivil` 하나만 `./leaveEntitlement` 에서)

```ts
export type DayAttendance = 'PRESENT' | 'EXCLUDE' | 'ABSENT';
export type AttendanceBasis = 'PUNCH' | 'EXCEPTION';
/** 배포 계약에서 실제 시행일로 바꾼다. 그 전에는 어떤 부여도 판정하지 않는다(설계 §6) */
export const LEAVE_ATTENDANCE_EFFECTIVE_FROM = '9999-12-31';
export interface AttendanceDay { scheduled: boolean; punched?: boolean; leave?: DayAttendance | null; }
export interface BasisHistoryEntry { basis: AttendanceBasis; from: string; at: string; }
export interface AttendanceInput {
  days: Record<string, AttendanceDay>; // 없는 날짜는 { scheduled: true } 로 본다
  basisHistory: BasisHistoryEntry[];   // 비면 모든 날 EXCEPTION
  firstPunchDate: string | null;       // 그 직원의 첫 출근 기록일
}
export interface AttendanceTally {
  scheduledTotal: number; excluded: number; workdays: number; attended: number;
  absentDates: string[]; projected: boolean; warnings: 'UNVERIFIED'[];
}
```

함수 다섯 개(export):
1. `basisOn(date: string, history: BasisHistoryEntry[]): AttendanceBasis` — `from <= date` 인 항목 가운데 `from` 이 가장 늦은 것, `from` 이 같으면 `at` 이 가장 늦은 것(문자열 비교)의 basis. 그런 항목이 없으면 `'EXCEPTION'`. 배열 순서에 기대지 않는다.
2. `tallyAttendance(input: AttendanceInput, start: string, endExclusive: string, today: string): AttendanceTally` — `d = start` 부터 `d < endExclusive` 동안 `addDaysCivil(d, 1)` 로 하루씩. 날마다 `day = input.days[d] ?? { scheduled: true }` 로 아래 순서대로 처음 맞는 것 하나:
   1. `!day.scheduled` → 세지 않는다(scheduledTotal 도 안 올림).
   2. `day.leave` 가 있으면 그 값.
   3. `d > today` → `'PRESENT'`.
   4. `basisOn(d, input.basisHistory) === 'PUNCH'` 이고 `input.firstPunchDate === null` → `'PRESENT'` 이고 warnings 에 `'UNVERIFIED'`(한 번만).
   5. `basisOn(...) === 'PUNCH'` 이고 `d >= input.firstPunchDate` → `day.punched ? 'PRESENT' : 'ABSENT'`.
   6. 나머지 → `'PRESENT'`.
   집계: scheduled 인 날마다 scheduledTotal+1, EXCLUDE 면 excluded+1, PRESENT 면 attended+1, ABSENT 면 absentDates 에 d 를 넣는다. `workdays = scheduledTotal - excluded`. `projected = addDaysCivil(endExclusive, -1) > today`.
3. `judgeRate(t: AttendanceTally): { passed: boolean; reason?: 'NO_WORKDAYS' }` — `t.workdays === 0` 이면 `{ passed: false, reason: 'NO_WORKDAYS' }`, 아니면 `{ passed: t.attended * 10 >= t.workdays * 8 }`(reason 키 없음).
4. `isPerfectMonth(t: AttendanceTally): boolean` — `t.workdays > 0 && t.attended === t.workdays`.
5. `proportionalHours(fullHours: number, t: AttendanceTally): number` — `t.scheduledTotal === 0` 이면 0. `t.attended * 10 >= t.scheduledTotal * 8` 이면 fullHours. 아니면 `Math.ceil((fullHours * t.workdays) / t.scheduledTotal)`.

### §3 `src/lib/hr/leaveEntitlement.ts` 바꿀 곳 세 군데

- :9 basis 유니온 끝에 `| 'LOW_ATTENDANCE_MONTHLY'` 를 더한다.
- :9 아래(인터페이스 안)에 두 줄: `hours?: number; // 정수. 판례 비례로 줄었을 때만 있다. 없으면 days×8` / `projected?: boolean; // 판정 기간이 today 뒤까지 이어져 미래 날을 출근으로 가정함`.
- :88-169 함수 나누기: `export function computeLeaveGrants(p: {…}): LeaveGrant[]` 의 이름을 `export function computeAllLeaveGrants` 로 바꾸고 주석 :88 을 `/** asOf 로 거르기 전 전체 부여 목록. joinDate 없음·OFF·asOf<joinDate → [] */` 로 바꾼다. 끝 :168-169 두 줄(주석과 filter return)을 `return allGrants;` 한 줄로 바꾼다. 그 아래에 새 함수:
  ```ts
  /** asOf 시점에 유효한(grantDate ≤ asOf ≤ expireDate) 부여 목록. joinDate 없음·OFF·asOf<joinDate → [] */
  export function computeLeaveGrants(p: { joinDate: string | null; asOf: string; mode: LeaveMode }): LeaveGrant[] {
    return computeAllLeaveGrants(p).filter((g) => g.grantDate <= p.asOf && p.asOf <= g.expireDate);
  }
  ```
  함수 본문의 계산은 한 글자도 바꾸지 않는다. 이 파일은 새 파일을 import 하지 않는다.

### §4 새 파일 `src/lib/hr/leaveAttendanceGrants.ts`

import: `./leaveEntitlement` 에서 `addDaysCivil, addMonthsCivil, computeAllLeaveGrants, computeLeaveGrants, parseDateParts` 와 타입 `LeaveGrant, LeaveMode`, `./leaveAttendanceRate` 에서 `LEAVE_ATTENDANCE_EFFECTIVE_FROM, tallyAttendance, judgeRate, isPerfectMonth, proportionalHours` 와 타입 `AttendanceInput, AttendanceTally`.

```ts
export interface LeaveAttendanceOptions { input: AttendanceInput; today: string; effectiveFrom?: string; }
export function computeLeaveGrantsWithAttendance(p: {
  joinDate: string | null; asOf: string; mode: LeaveMode; attendance?: LeaveAttendanceOptions;
}): LeaveGrant[]
```
- `p.attendance` 가 없으면 `return computeLeaveGrants(p)`.
- 있으면 `computeAllLeaveGrants(p)` 의 부여 g 마다 아래 규칙으로 0개 또는 1개로 바꾼 목록을 만들고, 끝에서 `g.grantDate <= p.asOf && p.asOf <= g.expireDate` 로 거른다. `eff = p.attendance.effectiveFrom ?? LEAVE_ATTENDANCE_EFFECTIVE_FROM`, `month(k) = [addMonthsCivil(join, k - 1), addMonthsCivil(join, k))`(끝 미포함), `tally(a, b) = tallyAttendance(input, a, b, today)`.
  1. `g.grantDate < eff` → g 그대로.
  2. basis `'FISCAL_PRORATED'` → g 그대로(설계 §12-2 Q2).
  3. basis `'MONTHLY_ACCRUAL'`: k = 1..11 가운데 `addMonthsCivil(join, k) === g.grantDate` 인 k. `t = tally(...month(k))`. `isPerfectMonth(t)` 면 g(`t.projected` 면 `projected: true` 를 더함), 아니면 뺀다.
  4. basis `'ANNIVERSARY'`: n = 1..200 가운데 `addMonthsCivil(join, n * 12) === g.grantDate` 인 n. 기간 P = `[addMonthsCivil(join, (n - 1) * 12), g.grantDate)`. 대체분 후보 달 = k ∈ [12(n−1)+1, 12n] 가운데 k ≥ 12.
  5. basis `'FISCAL_ANNUAL'`: Y = `parseDateParts(g.grantDate).y`, `pStart = String(Y - 1) + '-01-01'`. P = `[pStart, g.grantDate)`. 대체분 후보 달 = k = 12 부터 하나씩 올리며 `last = addDaysCivil(addMonthsCivil(join, k), -1)` 가 `last < g.grantDate` 인 동안 돌고, 그중 `last >= pStart` 인 k.
  6. 4·5 공통: `t = tally(P 시작, g.grantDate)`, `r = judgeRate(t)`, `pj = t.projected ? { projected: true } : {}`.
     - `r.reason === 'NO_WORKDAYS'` → 뺀다.
     - `r.passed`: `full = g.days * 8`, `h = proportionalHours(full, t)`. `h < full` 이면 `{ ...g, days: Math.ceil(h / 8), hours: h, ...pj }`, 아니면 `{ ...g, ...pj }`.
     - 아니면: `c` = 후보 달 가운데 `isPerfectMonth(tally(...month(k)))` 인 수. `c > 0` 이면 `{ bucket: 'ANNUAL', days: c, grantDate: g.grantDate, expireDate: g.expireDate, basis: 'LOW_ATTENDANCE_MONTHLY', ...pj }`, 아니면 뺀다.
  - 객체 키에 `hours`·`projected` 는 값이 있을 때만 넣는다(undefined 키를 만들지 마라 — §1 의 toEqual 이 키 모양을 본다).

### §5 줄 수 · 커밋 · 보고서

- 바뀐·새 파일 모두 `wc -l` 199 이하.

git commit -m "PGR148-LEAVE1: 연차 출근율 80% 순수 계산(출근율·월 개근·판례 비례·미래 가정, 시행일 상수로 운영 결과 불변)"

- `git add` 는 owns 의 코드·시험 파일 5개만. REPORT.md 에 verify 출력 마지막 40줄과 새 it 수(두 파일 각각). REPORT.md 는 커밋하지 않는다.

## 허용

- §1~§5 의 변경, 커밋 1개, REPORT.md 작성.

## 금지

- src/lib/hr/leaveEntitlement.test.ts:1 을 바꾸지 마라(기존 23건 표·단언 불변).
- src/lib/hr/leaveEntitlement.ts:89 computeAllLeaveGrants 본문의 계산식(월차 :106-117, HIRE_DATE :120-136, FISCAL :137-165)을 바꾸지 마라 — 이름 바꾸기와 끝 return 만.
- 호출부 src/services/leave/leaveBalance.service.ts:57, src/services/approval/approvalLeaveBalance.ts:31, src/hooks/hr/useLeaveBalance.ts:40 을 바꾸지 마라(다음 계약).
- src/lib/hr/leaveEntitlement.ts:1 에서 새 파일을 import 하지 마라(순환).
- LEAVE_ATTENDANCE_EFFECTIVE_FROM 을 '9999-12-31' 말고 다른 날짜로 두지 마라(시행일은 배포 계약에서 정한다).
- §1 의 기대값을 구현에 맞춰 바꾸지 마라. 기대값이 틀렸다고 보이면 고치지 말고 REPORT.md 에 it 이름·실제값을 적고 멈춰라. skip·todo·시간 제한 변경 금지.
- `--no-verify` 금지, 백그라운드 실행 금지.
