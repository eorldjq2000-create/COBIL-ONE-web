# SPEC — 연차·월차 자동계산 + 입사일 관리

## 0. 현황 (2026-09-25 코드 조사, 읽기 전용)

| 항목 | 현재 상태 | 근거 |
|---|---|---|
| 연차 카드 | 시간 단위 props(`totalAllocatedHours`, `usedHours`, `usedSickDays`), 1일=8시간. **import 0건(고아)** | `src/components/hr/LeaveSummaryCards.tsx:7-11,23-28` |
| 연차 탭 | 월별 달력 + 신청 목록만 있음, 잔여 표시 없음 | `src/app/[lang]/hr/components/HrLeaveFrame.tsx:20`, `src/components/hr/HrLeaveTab.tsx` |
| 신청 경로 A (HR 탭) | body를 그대로 펼쳐 저장(필드 제한 없음), `employee_name`을 클라이언트 값 우선 사용 | `src/app/api/hr/leave/route.ts:21-26`, `src/services/hr.service.ts:111-121` |
| 신청 경로 B (결재) | `doc_type==='휴가신청서'` → `LeaveRequests`, 휴가는 대표 자동 결재선 제외, uid·status 서버 강제 | `src/services/approval/approvalCreation.ts:12-13,56,81-89` |
| 결재 처리 | 결재선 없는 문서는 이사 이상 단순 결재, 최종 승인 시 `status:'APPROVED'` (트랜잭션 안) | `src/services/approval/approvalProcessing.ts:41,137-172,214` |
| 휴가 구분 | 결재 양식은 ID(`ANNUAL_DAY`,`ANNUAL_HOUR`,`HALF_AM`,`HALF_PM`,`SICK`…), HR 모달은 한글("연차","반차(오전)"…) | `src/components/approval/approval-form/constants.ts:3-15`, `src/components/hr/HrLeaveFormModal.tsx:58` |
| 시간 연차 | 폼에서 시간을 고르지만 결재 payload에 `leave_hours`가 **빠져** 저장 안 됨 | `src/components/approval/approval-form/LeaveFormSection.tsx:49-63`, `src/hooks/approval-dashboard/approvalActions.ts:53-63` |
| 입사일 | 쓰는 코드 없음. `joined_at`=앱 가입 시각. `join_date`는 데모에만 | `src/app/api/auth/register-staff/route.ts:110`, `src/lib/demoData.ts:137-141` |
| 퇴직금 | `join_date \|\| created_at?.slice?.(0,10) \|\| 오늘` → 실제 사용자는 근속 0일. 기준일도 UTC(`toISOString`) | `src/app/api/hr/severance/provision/route.ts:32,37` |
| 연차수당 계산기 | 미사용일수를 수동 입력받는 순수 함수 | `src/lib/hr/laborComplianceEngine.ts:102-118` |
| 직급 가중치 | 10~100 척도. 단, `companies/staff-update`는 1~99 사본을 따로 씀(드리프트) | `src/constants/rankWeight.ts:3-14`, `src/app/api/companies/staff-update/route.ts:7-10` |
| HR 편집 API | `hasHrPermission`(master·admin·`permission_level>=80`·`canViewHR`·`canViewAllPayroll`), 이사 미만은 같은 지점만, `allowedKeys` 화이트리스트, 권한 변경 시 WORM | `src/app/api/hr/staff/route.ts:29-34,57-66,69`, `staffUpdateExecutor.ts:84-103` |
| 규칙 | `Companies/**` 클라이언트 쓰기 전면 거부, `Settings` 문서는 회사원 읽기, `LeaveRequests` 읽기는 본인 또는 `getPermissionLevel()>=7` | `firestore.rules:5-8,321-323,495-498` |
| Users 규칙 | 같은 회사면 읽기 가능, 클라이언트 수정은 `dashboard_widgets`·`email`만 | `firestore.rules:263-302` |
| 회사 HR 설정 | `Companies/{cc}/Settings/HR` 문서 존재(`payday`, 지점 목록) | `src/app/api/companies/branches/handlers/branchActionHandlers.ts:8-9` |
| KST | `toKstDateString()`, `toKstDate()` | `src/lib/kst.ts:35,135` |
| 감사로그 | `logWORMEvent()` → `Companies/{cc}/WORM_Audit_Logs` 해시체인 | `src/lib/audit/wormLogger.ts:4-17,29` |

## 1. 데이터 모델

### 1-1. 입사일 — 정본 필드 하나
- **`Users/{uid}.join_date: string | null`** — KST 달력 날짜 `YYYY-MM-DD`. 시각·Timestamp 아님.
- 고른 이유: 퇴직금 코드가 이미 이 이름을 읽고(`provision/route.ts:37`) 데모 데이터도 이 이름이다. `joined_at`은 가입 시각이라 의미가 다르다 → **건드리지 않는다**(COBIL-admin `users/page.tsx`가 가입일로 씀).
- 마이그레이션: **없음.** `join_date`를 쓰는 코드가 0건이라 옮길 데이터가 없다. `joined_at`으로 자동 채우기는 **금지**(가입일 ≠ 입사일, 틀린 값으로 연차가 부여되면 되돌리기 어렵다).
- 읽기 호환: 없으면 `null` → 자동계산 제외, 화면에 "입사일 미입력".

### 1-2. 회사 설정
- `Companies/{cc}/Settings/HR` 문서(이미 있음)에 필드 추가:
```ts
leave_policy?: {
  mode: 'HIRE_DATE' | 'FISCAL_JAN1' | 'OFF';
  updated_at: Timestamp; updated_by: string; // uid
}
```
- 필드가 없으면 **`OFF`로 간주**(REVIEW Q1). 규칙상 회사원 읽기 가능(`firestore.rules:321-323`) — 민감정보 아님.

### 1-3. 휴가 신청 `Companies/{cc}/LeaveRequests/{id}` — 기존 컬렉션, 필드 추가
| 필드 | 타입 | 비고 |
|---|---|---|
| `type` | LeaveTypeId | 신규 문서는 ID만. 옛 한글 값은 읽을 때 매핑(§3-2) |
| `leave_bucket` | `'ANNUAL' \| 'MONTHLY' \| null` | 서버가 결정. null=차감 안 함 |
| `leave_hours` | int | 서버가 계산. 클라이언트 값 무시(단, `ANNUAL_HOUR`는 요청 시간 1~8 검증 후 채택) |
| `start_date`,`end_date` | `YYYY-MM-DD` | 기존 |

### 1-4. 수동 조정 `Companies/{cc}/LeaveAdjustments/{id}` — 신규, 추가 전용
```ts
{ uid: string; bucket: 'ANNUAL' | 'MONTHLY'; hours: number /* 정수, ± */;
  effective_date: string /* YYYY-MM-DD */; reason: string /* 필수 1~200자 */;
  created_by: string; created_at: Timestamp }
```
- 쓰기는 서버만(`Companies/**` write false로 이미 막힘). 읽기 규칙이 없으니 클라이언트 직접 읽기도 기본 거부 → **잔여 API로만 본다. 규칙 파일 변경 없음**(rules-parity 게이트 회피).
- 수정·삭제 API 없음. 틀렸으면 반대 부호 조정을 한 건 더 넣는다.

## 2. 계산 규칙 (근로기준법 제60조)

### 2-1. 공통
- 입력은 전부 KST 달력 날짜 문자열. 기준일 `asOf = toKstDateString()`.
- **기간 계산(민법 제157조 단서·제160조)**: 입사일 당일부터 셈. "입사일 + k개월(또는 n년)의 같은 날짜"에 휴가가 발생한다. 그 달에 같은 날짜가 없으면 **다음 달 1일**(예: 1/31 입사 → 3/1 첫 월차, 2/29 입사 → 다음해 3/1 첫 연차).
  - `addMonthsClamped`(`src/lib/qms/addMonthsClamped.ts`)는 말일로 **당겨서** 맞추므로 쓰지 않는다(하루 빨리 발생).
- 연차 발생 조건인 "1년 근로 완료"는 **입사 1주년 당일에 재직 중**일 때(대법원 2021다227100 이후 고용노동부 해석: 366일째 재직). 1주년 전날 퇴사하면 15일 없음.
- 출근율 80%·월 개근은 **충족으로 가정**. 결근은 조정(-)으로 반영.
- 부여는 **정수 일**. 사용은 **정수 시간**(1일=8시간, 반차=4시간, 시간 연차=1~8시간).
- 부여 대상: `work_type ∈ {'근무자', 미설정}`. `프리랜서`·`알바`·`퇴직자`는 자동부여 없음(조정만 가능).

### 2-2. `HIRE_DATE` (입사일 기준)
- **월차(MONTHLY)**: k=1..11, 발생일 = 입사일+k개월. 각 1일. 소멸 = 1주년 전날(제60조⑦ 단서).
- **연차(ANNUAL)**: n=1,2,…, 발생일 = 입사일+n년. 일수 = `min(25, 15 + floor((n-1)/2))`. 소멸 = 다음 발생일 전날.

### 2-3. `FISCAL_JAN1` (1월1일 일괄) — 업계 통상 방식으로 확정
- 월차: `HIRE_DATE`와 **동일**(법정 최저선이라 회계연도로 바꿀 수 없다).
- 입사 다음해 1월1일(Y = 입사연도+1): **비례 연차** = `ceil(15 × 입사연도 재직일수 / 입사연도 일수)`. 재직일수 = 입사일~12/31(양끝 포함), 일수 = 365 또는 366. **올림**을 고른 이유: 소수점 처리는 근로자에게 유리해야 분쟁이 없고, "소수점 없음" 요구와도 맞는다(REVIEW L1).
- Y ≥ 입사연도+2: 1월1일에 `min(25, 15 + floor((c-1)/2))`, c = **Y년 1월1일 기준 만 근속연수**(입사일 기준으로 센 완료 연수). 입사일 기준보다 유리하거나 같게 맞추려고 "회계연도 수"가 아니라 "만 근속연수"를 쓴다.
- 소멸: 부여된 해 12/31.
- 퇴사 시 입사일 기준과 비교 정산은 v1 범위 밖(REVIEW L2) — 잔여 API가 두 방식 합계를 함께 반환해서 화면에 참고로 보여준다.

### 2-4. `OFF` (자동계산 끄기 — 5인 미만 대비)
- 자동 부여 없음. 조정(+)이 곧 부여. 버킷은 `ANNUAL` 하나, 기간은 **달력 연도**(1/1~12/31).
- 월차 구분은 신청 폼에서 숨긴다.

### 2-5. 잔여
```
잔여(버킷) = Σ 유효 부여(일×8) + Σ 조정(시간, effective_date ∈ 버킷 기간)
           − Σ 사용(APPROVED, leave_bucket 일치, start_date ∈ 버킷 기간)
           − Σ 대기(PENDING/IN_PROGRESS, 같은 조건)   ← 신청 가능 잔여에만
```
- 버킷 기간: MONTHLY = [입사일, 1주년 전날], ANNUAL = 현재 유효 연차 부여의 [발생일, 소멸일]. OFF = 올해.
- 음수 가능(방식 변경·조정 후). 화면은 "초과 사용 N시간"으로 표시, 추가 신청은 409.

## 3. 휴가 구분

### 3-1. 정본 목록 — `src/lib/hr/leaveTypes.ts` 신규 (결재 `constants.ts`의 ID를 그대로 쓰고 `MONTHLY` 추가)
| ID | 표시 | 버킷 | 시간 |
|---|---|---|---|
| `ANNUAL_DAY` | 연차(일) | ANNUAL | 소정근로일 × 8 |
| `HALF_AM` / `HALF_PM` | 반차 | ANNUAL(1년 미만이면 MONTHLY) | 4 |
| `ANNUAL_HOUR` | 시간 연차 | ANNUAL(1년 미만이면 MONTHLY) | 1~8 |
| `MONTHLY` **신규** | 월차(입사 1년 미만) | MONTHLY | 소정근로일 × 8 |
| `SICK` | 병가 | 없음(차감 안 함) | 기록만 |
| `CONDOLE`,`PUBLIC`,`SHORT_PARENTAL`,`MATERNITY_SPOUSE`,`MISCARRIAGE_SPOUSE`,`INFERTILITY` | 기존 그대로 | 없음 | 기록만 |
- 연차류(`ANNUAL_DAY`·반차·시간 연차) 버킷 결정: 시작일이 1주년 전이고 MONTHLY 잔여가 신청 시간 이상이면 MONTHLY, 아니면 ANNUAL(직원은 월차/연차 구분을 몰라도 된다). 한 신청을 두 버킷에 쪼개지 않는다 — 어느 쪽도 모자라면 409. `MONTHLY`를 직접 고르면 MONTHLY만.
- 소정근로일 = 시작~종료의 월~금 − 공휴일(`fetchPublicHolidays`, `src/lib/hr/koreaHolidayApi.ts:27`). 공휴일 조회 실패 시 평일만 세고 문서에 `holiday_check:'SKIPPED'` 남김.

### 3-2. 옛 한글 값 매핑(읽기 전용)
`연차→ANNUAL_DAY, 반차(오전)→HALF_AM, 반차(오후)→HALF_PM, 병가→SICK, 경조사→CONDOLE, 공가→PUBLIC`. `leave_hours` 없는 옛 APPROVED 문서는 읽을 때 같은 규칙으로 계산.

## 4. API (전부 `verifyUser` → 회사코드는 토큰의 사용자 문서에서, zod 스키마 `src/validators/leave.schema.ts`)

| 메서드·경로 | 권한 | 동작 |
|---|---|---|
| `GET /api/hr/leave-policy` | 회사원 | `{ mode }` (없으면 OFF) |
| `POST /api/hr/leave-policy` | `role==='master'` 또는 `rank==='대표'` | `{ mode }` 저장. `{ preview:true }`면 저장 없이 직원별 잔여 변화 반환. WORM(`LeavePolicy`, before/after) |
| `GET /api/hr/leave/balance?uid=` | 본인, 또는 `hasHrPermission`(+이사 미만은 같은 지점) | 버킷별 부여·조정·사용·대기·잔여(시간), 부여 내역, `join_date_missing`, FISCAL이면 `hire_date_basis_total` |
| `POST /api/hr/leave/adjust` | `hasHrPermission`, 지점 범위, **본인 대상 금지(master 제외)** | 조정 1건 추가 + WORM(`LeaveAdjustments`) |
| `POST /api/hr/leave` (기존) | 로그인 | body 화이트리스트(`type,start_date,end_date,reason,leave_hours`), `employee_name`은 서버 사용자명, 버킷·시간 계산, 잔여 부족 409, 입사일 미입력+차감 구분 409(`JOIN_DATE_MISSING`), 버킷 기간을 넘는 신청 400. `dry_run:true`면 저장 없이 `{bucket, leave_hours, remaining_after, excluded_holidays}` 반환(폼 요약 상자용 — 클라이언트에 계산 중복 금지) |
| `POST /api/approval/approve` CREATE 휴가신청서 (기존) | 로그인 | 위와 같은 준비 함수 `prepareLeaveRequest()` 통과 후 저장 |
| 최종 승인(기존 처리 함수) | 기존 | `LeaveRequests`이고 버킷이 있으면 **트랜잭션 안에서 잔여 재확인**, 부족하면 409 |
| `POST /api/hr/staff` (기존) `updates.join_date` | 기존 `hasHrPermission`+지점 범위, **본인 대상 금지(master 제외)** | 정규식 `^\d{4}-\d{2}-\d{2}$` + 실존 날짜 + 1950-01-01 ≤ 값 ≤ 오늘(KST)+31일. `null` 허용(삭제). WORM(`Users.join_date`) |
| `GET /api/hr/severance/provision` (기존) | 기존 | `join_date`만 읽음. 없으면 `join_date_missing:true, is_eligible:false`. 기준일 `toKstDateString()` |

- 에러 응답은 `apiError()`(`src/lib/apiErrorResponse`) — 내부 메시지 노출 금지.
- 거부 테스트는 상태코드 + **쓰기 0회**를 같이 단언한다.

## 5. 순수 계산 함수 — `src/lib/hr/leaveEntitlement.ts`
```ts
export type LeaveMode = 'HIRE_DATE' | 'FISCAL_JAN1' | 'OFF';
export type LeaveBucket = 'ANNUAL' | 'MONTHLY';
export interface LeaveGrant {
  bucket: LeaveBucket; days: number;        // 정수
  grantDate: string; expireDate: string;    // YYYY-MM-DD, 양끝 포함
  basis: 'MONTHLY_ACCRUAL' | 'ANNIVERSARY' | 'FISCAL_PRORATED' | 'FISCAL_ANNUAL';
}
/** asOf 시점에 유효한(grantDate ≤ asOf ≤ expireDate) 부여 목록. joinDate 없음·OFF·asOf<joinDate → [] */
export function computeLeaveGrants(p: { joinDate: string | null; asOf: string; mode: LeaveMode }): LeaveGrant[];
/** 민법 160조: from + months 의 같은 날짜, 없으면 다음 달 1일 */
export function addMonthsCivil(date: string, months: number): string;
```
- Date 객체·타임존 없이 `y,m,d` 정수 연산만(서버 TZ 무관). 날짜 비교는 문자열 비교.

## 6. 테스트표 (`leaveEntitlement.test.ts`, asOf 시점 유효 부여 합계 일수)

| # | mode | joinDate | asOf | 월차 | 연차 | 확인하는 것 |
|---|---|---|---|---|---|---|
| 1 | HIRE | 2025-03-02 | 2025-03-15 | 0 | 0 | 1개월 전 |
| 2 | HIRE | 2025-03-02 | 2025-04-01 | 0 | 0 | 발생 전날 |
| 3 | HIRE | 2025-03-02 | 2025-04-02 | 1 | 0 | 첫 월차 |
| 4 | HIRE | 2025-03-02 | 2025-12-31 | 9 | 0 | 연도 경계에도 누적 유지 |
| 5 | HIRE | 2025-03-02 | 2026-03-01 | 11 | 0 | 최대 11, 소멸 당일까지 유효 |
| 6 | HIRE | 2025-03-02 | 2026-03-02 | 0 | 15 | 월차 소멸 + 1주년 15 |
| 7 | HIRE | 2025-03-02 | 2028-03-01 | 0 | 15 | 만 2년차는 15 |
| 8 | HIRE | 2025-03-02 | 2028-03-02 | 0 | 16 | 만 3년 +1 |
| 9 | HIRE | 2005-01-10 | 2026-01-10 | 0 | 25 | 만 21년 = 25 |
| 10 | HIRE | 2000-01-10 | 2026-06-01 | 0 | 25 | 상한 25 |
| 11 | HIRE | 2025-01-31 | 2025-02-28 | 0 | 0 | 2/31 없음 → 3/1 발생 |
| 12 | HIRE | 2025-01-31 | 2025-03-01 | 1 | 0 | 민법 160조 |
| 13 | HIRE | 2024-02-29 | 2025-02-28 | 11 | 0 | 윤일 입사, 1주년 전 |
| 14 | HIRE | 2024-02-29 | 2025-03-01 | 0 | 15 | 윤일 1주년 = 3/1 |
| 15 | HIRE | null | 2026-01-01 | 0 | 0 | 입사일 미입력 |
| 16 | OFF | 2020-01-01 | 2026-01-01 | 0 | 0 | 자동부여 없음 |
| 17 | HIRE | 2026-10-01 | 2026-09-25 | 0 | 0 | 입사 예정자 |
| 18 | FISCAL | 2025-07-01 | 2025-12-31 | 5 | 0 | 첫해 월차는 입사일 기준 |
| 19 | FISCAL | 2025-07-01 | 2026-01-01 | 6 | 8 | 15×184/365=7.56 → 올림 8 |
| 20 | FISCAL | 2025-07-01 | 2026-07-01 | 0 | 8 | 월차 1주년 소멸, 비례분 유지 |
| 21 | FISCAL | 2025-07-01 | 2027-01-01 | 0 | 15 | 비례분 12/31 소멸, 만 1년 15 |
| 22 | FISCAL | 2025-01-01 | 2028-01-01 | 0 | 16 | 1/1 입사는 만 3년 → 16(입사일 기준과 동일) |
| 23 | FISCAL | 2025-12-31 | 2026-01-01 | 0 | 1 | 재직 1일 → 올림 1 |

- 추가 단언: `addMonthsCivil('2025-01-31',1)==='2025-03-01'`, `('2025-01-28',1)==='2025-02-28'`, `('2024-02-29',12)==='2025-03-01'`.

## 7. 감사로그·예외

- WORM 3종: 입사일 변경(before/after), 방식 변경(before/after + 영향 직원 수), 조정 추가. `logWORMEvent` 재사용.
- 퇴사자(`work_type==='퇴직자'`): 새 부여 없음, 기존 잔여는 조회만. 신청 불가(403).
- 입사일 미입력: 차감 구분 신청 409, 병가 등은 허용. HR 연차 탭 상단에 "입사일 미입력 N명" 배지.
- 휴직: 필드 없음. 인사권한자가 조정으로 처리(육아휴직은 출근 간주 — 제60조⑥, 차감하지 말 것을 화면 도움말에 명시).
- 연도·버킷 경계를 넘는 신청: 400 "나눠서 신청해 주세요".
- 방식 변경: 저장 즉시 재계산(계산이 조회 시점이라 이관 작업 없음). 저장 전 미리보기 필수(FLOW §4).

## 8. 구현 배치 (각 ≤10 파일, 순서대로)

**배치 1 — 계산·조회 (새 파일만, 기존 동작 무변경)**
1. `src/lib/hr/leaveEntitlement.ts` (신규)
2. `src/lib/hr/leaveEntitlement.test.ts` (신규, §6 23건)
3. `src/lib/hr/leaveTypes.ts` (신규: 구분 메타·옛 값 매핑·`countLeaveHours`)
4. `src/lib/hr/leaveTypes.test.ts` (신규)
5. `src/validators/leave.schema.ts` (신규)
6. `src/services/leave/leaveBalance.service.ts` (신규: 정책 읽기·잔여 계산)
7. `src/services/leave/leaveBalance.service.test.ts` (신규)
8. `src/app/api/hr/leave-policy/route.ts` (신규)
9. `src/app/api/hr/leave/balance/route.ts` (신규)
10. `src/app/api/hr/leave/adjust/route.ts` (신규)

**배치 2 — 쓰기 경로·입사일·퇴직금**
1. `src/services/leave/prepareLeaveRequest.ts` (신규)
2. `src/services/leave/prepareLeaveRequest.test.ts` (신규)
3. `src/app/api/hr/leave/route.ts`
4. `src/services/hr.service.ts` (`requestLeave` 화이트리스트)
5. `src/services/approval/approvalCreation.ts` (휴가신청서 → `prepareLeaveRequest`)
6. `src/services/approval/approvalProcessing.ts` (최종 승인 잔여 재확인)
7. `src/app/api/hr/staff/route.ts` (`join_date` 허용키·검증·본인 금지)
8. `src/app/api/hr/staff/staffUpdateExecutor.ts` (입사일 WORM)
9. `src/app/api/hr/severance/provision/route.ts`
10. `src/app/api/hr/severance/provision/provision.test.ts`

**배치 3 — 화면** (코드 10 + 번역 4, 번역은 기계적 추가)
1. `src/hooks/hr/useLeaveBalance.ts` (신규)
2. `src/components/hr/LeaveSummaryCards.tsx` (버킷별 표시로 확장)
3. `src/components/hr/LeaveGrantHistory.tsx` (신규)
4. `src/components/hr/LeavePolicyPanel.tsx` (신규)
5. `src/components/hr/HrLeaveTab.tsx` (카드·패널 장착)
6. `src/components/hr/HrLeaveFormModal.tsx` (ID 구분·신청자명 입력 제거·잔여 표시)
7. `src/components/staff/JoinDateField.tsx` (신규)
8. `src/components/staff/StaffEditModal.tsx` (입사일 필드 장착)
9. `src/components/approval/approval-form/constants.ts` (`MONTHLY` 추가)
10. `src/hooks/approval-dashboard/approvalActions.ts` (`leave_hours` 전송)
- 번역: `src/locales/{ko,en,ja,zh}.json`

- 각 배치 verify = `npm run harness` 전체(부분 vitest 금지). 배치 3 완료 조건 = FLOW §3 경로 브라우저 주행 스크린샷.
- COBIL-admin: 변경 없음. 확인만 — `Users.join_date` 신규 필드를 관리자앱이 덮어쓰지 않는지(`grep -rn "join_date" COBIL-admin/src` 0건 확인됨, 2026-09-25).
