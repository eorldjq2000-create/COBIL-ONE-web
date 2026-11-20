---
intent: "PGR149-LEAVE2: 연차 출근율 80% 판정의 휴가 유형 조각. 휴가 유형마다 출근율 분류(PRESENT 출근 간주·EXCLUDE 분모 제외·ABSENT 결근)와 직원 신청 가능 여부를 붙이고, 병가를 유급·무급으로 나누고, 법 제60조⑥ 휴가·휴직 유형과 관리자만 등록하는 유형 4종을 더한다. 관리자 전용 유형을 넣는 이 커밋에 직원 신청 거부(400)를 같이 넣는다 — 따로 나가면 직원이 '무단 결근 아님'·'출근 인정'을 스스로 신청할 수 있다(설계 §4 [높])"
risk: medium
base: 489977ad
design: "A:/lanes/_drafts/design/leave-attendance-80/SPEC.md §4·§11·§13 ②, 사장님 결정 §12-1·§12-3"
owns:
  - src/lib/hr/leaveTypes.ts
  - src/lib/hr/leaveTypes.attendance.test.ts
  - src/components/approval/approval-form/constants.ts
  - src/validators/leave.schema.ts
  - src/services/leave/prepareLeaveRequest.ts
  - src/services/leave/prepareLeaveRequest.requestable.test.ts
  - REPORT.md
owns_source: "클로드 확인(489977ad, 11-20 저녁). 유형 정의는 src/lib/hr/leaveTypes.ts:3-15(LeaveTypeId), :17-22(LeaveTypeMeta), :24-37(LEAVE_TYPES), :39(ALL_LEAVE_TYPE_IDS), :41-48(옛 한글 매핑), :50-59(normalizeLeaveType, 전체 목록을 받아 줌), :61-66(isDeductibleLeaveType). Record 로 유형을 전수 매핑하는 곳은 없다(grep 0). 직원 신청은 src/services/leave/prepareLeaveRequest.ts:77-78 이 null 만 거부하고, 그 앞(:72-76)에는 DB 읽기가 없다. 이 함수는 신청 라우트와 결재 생성(approvalCreation.ts:103-104)·회수(approvalWithdraw.ts:153)가 함께 쓴다. LeaveRequestSchema(src/validators/leave.schema.ts:43-44)는 다른 파일에서 쓰지 않는다(grep 0). 결재 양식 목록은 src/components/approval/approval-form/constants.ts:4-17 이고 LeaveFormSection.tsx:43 이 그대로 그린다, 라벨만 찾는 곳은 useApprovalFormSubmit.ts:130·ApprovalFormModal.tsx:82. 서버 근태 엔진 src/server/engines/attendance/calcLeave.ts 는 leaveTypes 를 import 하지 않는다. line-guard 는 200줄 넘는 파일 개수 래칫이고 leaveTypes.ts 는 지금 155줄이다"
tests_checked:
  - "src/lib/hr/leaveTypes.test.ts 는 normalize·isDeductible·countWorkingDays·countLeaveHours·resolveLeaveBucket 를 기존 12유형으로만 단언하고 목록 길이를 단언하지 않는다(grep length 0) — 그대로 통과해야 한다. src/services/leave/prepareLeaveRequest.test.ts:55 는 SICK 신청 허용을 단언한다 — SICK 은 requestable:true 로 남기므로 그대로. 결재 양식 constants 를 import 하는 시험은 없다(grep 0)"
verify: npx vitest run src/lib/hr/leaveTypes.attendance.test.ts src/services/leave/prepareLeaveRequest.requestable.test.ts && npx vitest run src/lib/hr/leaveTypes.test.ts src/services/leave/prepareLeaveRequest.test.ts && npx tsc --noEmit -p tsconfig.json && node scripts/harness/line-guard.mjs && npm run lint
attempt: 1
prior_failure:
  - none
open:
  - none
---

# PGR149-LEAVE2 — 휴가 유형에 출근율 분류·신청 가능 여부

## 할 일

### §1 실패하는 시험 먼저 — 새 파일 두 개

**`src/lib/hr/leaveTypes.attendance.test.ts`** (import 는 `./leaveTypes` 의 `LEAVE_TYPES, attendanceOfLeaveType, isRequestableLeaveType, REQUESTABLE_LEAVE_TYPE_IDS, isDeductibleLeaveType, resolveLeaveBucket` 와 `@/validators/leave.schema` 의 `LeaveRequestSchema`). it 이름은 따옴표 그대로:

| it 이름 | 단언 |
|---|---|
| "SICK_PAID 는 PRESENT, SICK_UNPAID 는 ABSENT" | attendanceOfLeaveType('SICK_PAID') toEqual({ attendance: 'PRESENT' }), ('SICK_UNPAID') toEqual({ attendance: 'ABSENT' }) |
| "기존 SICK·'병가' 는 PRESENT" | ('SICK')·('병가') 둘 다 toEqual({ attendance: 'PRESENT' }) |
| "관리자 전용 4종은 requestable=false" | STRIKE_EXCLUDED·LOCKOUT_UNLAWFUL·ATTENDANCE_CONFIRMED·UNEXCUSED_ABSENCE 각각 LEAVE_TYPES 의 requestable false, isRequestableLeaveType false, REQUESTABLE_LEAVE_TYPE_IDS 에 없음. ANNUAL_DAY·SICK·SICK_PAID·PARENTAL_LEAVE 는 isRequestableLeaveType true. isRequestableLeaveType('XYZ')·(null) false |
| "법 ⑥ 유형은 PRESENT" | SHORT_PARENTAL·PREGNANCY_LEAVE·PARENTAL_LEAVE·OCC_INJURY_LEAVE·REDUCED_HOURS_PARENTAL·REDUCED_HOURS_PREGNANCY 각각 toEqual({ attendance: 'PRESENT' }) |
| "쟁의·휴직·결근 분류" | STRIKE_EXCLUDED 'EXCLUDE', UNPAID_LEAVE_OF_ABSENCE 'EXCLUDE', LOCKOUT_UNLAWFUL 'PRESENT', ATTENDANCE_CONFIRMED 'PRESENT', UNEXCUSED_ABSENCE 'ABSENT'(attendance 값) |
| "기존 유형의 attendance 기본값은 PRESENT" | ANNUAL_DAY·ANNUAL_HOUR·HALF_AM·HALF_PM·MONTHLY·CONDOLE·PUBLIC·MATERNITY_SPOUSE·MISCARRIAGE_SPOUSE·INFERTILITY 각각 toEqual({ attendance: 'PRESENT' }) |
| "매핑 안 되는 유형은 PRESENT 이고 UNMAPPED_LEAVE_TYPE" | attendanceOfLeaveType('XYZ')·(null)·(undefined) 각각 toEqual({ attendance: 'PRESENT', warning: 'UNMAPPED_LEAVE_TYPE' }) |
| "신설 유형은 모두 차감 대상이 아니고 버킷이 없다" | 신설 12종(§2 표) 각각 isDeductibleLeaveType false, resolveLeaveBucket({ type, joinDate: '2025-01-01', startDate: '2025-06-01' }) null |
| "LeaveRequestSchema 는 관리자 전용 유형을 거부하고 SICK_PAID 를 받는다" | safeParse({ type: 'STRIKE_EXCLUDED', start_date: '2026-10-01', end_date: '2026-10-01' }).success false, 같은 모양 type 'SICK_PAID' 는 true |

**`src/services/leave/prepareLeaveRequest.requestable.test.ts`** — 첫 줄부터 `describe` 앞까지(목·`vi.mock`·`beforeEach` 의 fetch·환경변수·`clearHolidayCache`, `setupUserMock`)는 `src/services/leave/prepareLeaveRequest.test.ts:1-41` 을 그대로 옮겨 쓴다. it 두 개:

| it 이름 | 내용 |
|---|---|
| "관리자 전용 4종은 직원 신청이 400 이고 DB·잔여를 읽지 않는다" | 4종 각각 `payload = { type, start_date: '2026-10-01', end_date: '2026-10-01' }` 로 `prepareLeaveRequest({ company_code, requesterUid, payload })` 가 던진 오류의 status 400, code 'LEAVE_TYPE_NOT_REQUESTABLE'(try/catch 로 받아 단언하고, 던지지 않으면 `expect.fail`). 반복 뒤 `expect(mocks.getAdminDb).not.toHaveBeenCalled()`, `expect(mocks.getLeaveBalance).not.toHaveBeenCalled()` |
| "SICK_PAID·SICK_UNPAID 신청은 입사일이 없어도 허용(bucket null)" | `setupUserMock({ company_code, user_name: '홍길동', work_type: '근무자', join_date: null })` 뒤 두 유형 각각 `{ type, start_date: '2026-10-01', end_date: '2026-10-01' }` → res.data.type 이 그 유형, res.data.leave_bucket null, res.data.leave_hours 8 |

### §2 `src/lib/hr/leaveTypes.ts`

- :3-15 LeaveTypeId 에 12종을 더한다. 줄 수를 아끼려고 한 줄에 넷씩 세 줄로 쓴다: `| 'SICK_PAID' | 'SICK_UNPAID' | 'PREGNANCY_LEAVE' | 'PARENTAL_LEAVE'` / `| 'OCC_INJURY_LEAVE' | 'REDUCED_HOURS_PARENTAL' | 'REDUCED_HOURS_PREGNANCY' | 'UNPAID_LEAVE_OF_ABSENCE'` / `| 'STRIKE_EXCLUDED' | 'LOCKOUT_UNLAWFUL' | 'ATTENDANCE_CONFIRMED' | 'UNEXCUSED_ABSENCE'`. 끝 `;` 는 마지막 줄로 옮긴다.
- :17 위에 `export type LeaveAttendanceFlag = 'PRESENT' | 'EXCLUDE' | 'ABSENT';` 한 줄.
- :17-22 LeaveTypeMeta 의 `isDeductible: boolean;` 아래에 `attendance: LeaveAttendanceFlag; // 출근율 80% 판정 분류(근로기준법 제60조①⑥)` / `requestable: boolean; // false 면 관리자만 등록, 직원 신청은 400` 두 줄.
- :24-37 기존 12줄 각각 끝 `isDeductible: …` 뒤에 `, attendance: 'PRESENT', requestable: true` 를 붙인다(SICK 포함 — 옛 기록은 유급인지 알 수 없어 출근, 불이익 금지). 그 아래(:36 INFERTILITY 줄 다음)에 12줄, 모두 `defaultBucket: null, isDeductible: false`:

| id | label | attendance | requestable |
|---|---|---|---|
| SICK_PAID | 병가 (유급) | PRESENT | true |
| SICK_UNPAID | 병가 (무급) | ABSENT | true |
| PREGNANCY_LEAVE | 출산전후휴가 | PRESENT | true |
| PARENTAL_LEAVE | 육아휴직 | PRESENT | true |
| OCC_INJURY_LEAVE | 업무상 부상·질병 휴업 | PRESENT | true |
| REDUCED_HOURS_PARENTAL | 육아기 근로시간 단축 (근무 요일 단축 기간) | PRESENT | true |
| REDUCED_HOURS_PREGNANCY | 임신기 근로시간 단축 (근무 요일 단축 기간) | PRESENT | true |
| UNPAID_LEAVE_OF_ABSENCE | 휴직 (일반) | EXCLUDE | true |
| STRIKE_EXCLUDED | 적법 쟁의·직장폐쇄·노조전임 (관리자 등록) | EXCLUDE | false |
| LOCKOUT_UNLAWFUL | 위법 직장폐쇄 (관리자 등록) | PRESENT | false |
| ATTENDANCE_CONFIRMED | 출근 인정 — 외근·출장·재택 (관리자 등록) | PRESENT | false |
| UNEXCUSED_ABSENCE | 무단 결근 (관리자 등록) | ABSENT | false |

- :39 아래에 `export const REQUESTABLE_LEAVE_TYPE_IDS: LeaveTypeId[] = LEAVE_TYPES.filter((t) => t.requestable).map((t) => t.id);`
- :41-48 옛 한글 매핑은 바꾸지 않는다('병가' → SICK 그대로).
- :66(isDeductibleLeaveType 끝) 아래에 두 함수:
  ```ts
  export function isRequestableLeaveType(type: LeaveTypeId | string | null | undefined): boolean {
    const norm = normalizeLeaveType(type);
    return norm ? LEAVE_TYPES.some((t) => t.id === norm && t.requestable) : false;
  }

  /** 출근율 판정 분류. 모르는 코드는 근로자에게 불리하지 않게 출근으로 보고 경고를 단다(설계 §4) */
  export function attendanceOfLeaveType(type: string | null | undefined): { attendance: LeaveAttendanceFlag; warning?: 'UNMAPPED_LEAVE_TYPE' } {
    const norm = normalizeLeaveType(type);
    const meta = norm ? LEAVE_TYPES.find((t) => t.id === norm) : undefined;
    return meta ? { attendance: meta.attendance } : { attendance: 'PRESENT', warning: 'UNMAPPED_LEAVE_TYPE' };
  }
  ```
- 파일은 `wc -l` 199 이하.

### §3 `src/validators/leave.schema.ts`

- :2 를 `import { REQUESTABLE_LEAVE_TYPE_IDS } from '@/lib/hr/leaveTypes';` 로.
- :44 를 `  type: z.enum(REQUESTABLE_LEAVE_TYPE_IDS as [string, ...string[]]),` 로.

### §4 `src/services/leave/prepareLeaveRequest.ts`

- :2 import 목록에 `isRequestableLeaveType` 를 더한다.
- :78 바로 아래 한 줄: `  if (!isRequestableLeaveType(normalizedType)) throw new LeaveRequestError(400, '관리자만 등록할 수 있는 휴가 구분입니다.', 'LEAVE_TYPE_NOT_REQUESTABLE');`

### §5 `src/components/approval/approval-form/constants.ts`

- :14 `  { id: 'SICK', label: '병가' },` 를 두 줄 `  { id: 'SICK_PAID', label: '병가 (유급)' },` / `  { id: 'SICK_UNPAID', label: '병가 (무급)' },` 로 바꾼다.
- :12 INFERTILITY 줄 아래에 여섯 줄(직원 신청 가능 신설 유형, 라벨은 §2 표 그대로): PREGNANCY_LEAVE, PARENTAL_LEAVE, OCC_INJURY_LEAVE, REDUCED_HOURS_PARENTAL, REDUCED_HOURS_PREGNANCY, UNPAID_LEAVE_OF_ABSENCE.
- 관리자 전용 4종은 이 목록에 넣지 않는다.

### §6 커밋·보고서

git commit -m "PGR149-LEAVE2: 휴가 유형에 출근율 분류·신청 가능 여부, 병가 유급·무급 분리, 관리자 전용 유형 직원 신청 400"

- `git add` 는 owns 의 코드·시험 파일 6개만. REPORT.md 에 verify 출력 마지막 40줄과 새 it 수. REPORT.md 는 커밋하지 않는다.

## 허용

- §1~§6 의 변경, 커밋 1개, REPORT.md 작성.

## 금지

- src/lib/hr/leaveTypes.test.ts:1 과 src/services/leave/prepareLeaveRequest.test.ts:1 을 바꾸지 마라(기존 단언 불변).
- SICK 을 LEAVE_TYPES(src/lib/hr/leaveTypes.ts:30)에서 지우거나 requestable false 로 두지 마라(옛 기록 읽기·기존 시험 :55).
- src/lib/hr/leaveTypes.ts:41 옛 한글 매핑, :50 normalizeLeaveType, countLeaveHours·resolveLeaveBucket 본문을 바꾸지 마라.
- src/lib/hr/leaveEntitlement.ts:1 을 바꾸지 마라(병렬 계약 PGR148 이 가진 파일).
- 신청 거부를 :78 말고 DB 를 읽은 뒤에 두지 마라(거부 시험이 DB 읽기 0건을 단언한다).
- §1 의 기대값을 구현에 맞춰 바꾸지 마라. 틀렸다고 보이면 REPORT.md 에 it 이름·실제값을 적고 멈춰라. skip·todo·시간 제한 변경 금지.
- `--no-verify` 금지, 백그라운드 실행 금지.
