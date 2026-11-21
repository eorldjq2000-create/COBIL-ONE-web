---
feature: PG 연차 H 화면 — 기능명세
status: 확정(2026-11-21). 기준 rebuild/pgr35-all 134dd3c1(PGR166 병합 뒤 — 서버·화면 모두). 서버 사실은 노트북 클로드 대조(A:/lanes/_rclaude/PGR167-SRV.md·PGR167-UI.md) + 클로드 원문 재확인
선행: PRD.md(이 폴더), 상위 SPEC A:/lanes/_drafts/design/pg-leave-accrual/SPEC.md
---
# SPEC — 연차 화면(H)

## 0. 결정 (사장님께 묻지 않고 조사·코드로 정함)
| ID | 결정 | 근거 |
|---|---|---|
| D1 | 연차 켜기 막음은 없다. PGR163 이 ATTENDANCE_RULE_REQUIRED 를 지웠고, 처음 켠 날이 `started_on` 으로 저장돼 그날부터 출근율 판정이 돈다. 설정 화면은 시작일을 보이고, 켜는 저장은 확인 대화로 "첫 연차 기록 뒤 방식 고정"을 알린다. 서버 변경 없음 | saveSettings.ts:40, settings.ts:33·100-102. 다우오피스 "연차 시작하기" 뒤 기준 변경 불가 안내 |
| D2·D3 | 신청은 직원 본인만. 관리자 대리 신청 없음. 범용 생성은 405 CREATE_NOT_ALLOWED(PGR165). 인사 휴가 탭의 "휴가 신청" 버튼은 관리자 본인 신청으로 연다. 초안(DRAFT) 모드는 화면에서 없앤다(서버가 이미 막음). 옛 DRAFT 행이 있으면 목록의 "제출" 버튼은 남긴다(전이 DRAFT→SUBMITTED 는 허용) | hr_approval_hr2.ts:24·37-40. 경쟁사 3곳 공개 자료에 대리 등록 후 승인 생략 없음 |
| D4 | 승인 취소를 넣는다. 승인 권한자가 사유(1~500자)를 적고 취소하면 법정 연차는 원장에 되돌림 1행이 생겨 잔여가 복구된다 | cancel/route.ts:12-16, requestRules.ts:112-131. 다우 강제반려 시 연차 자동 복구, flex 회수 |
| D5 | 고지 문구: "연차는 법정 기준만큼 자동으로 생깁니다. 더 주는 것은 조정으로 합니다." | 사장님 11-20 "딱 법만큼" |
| M1 | 예정(PROJECTED) 부여가 들어간 버킷의 "남은·신청 가능" 옆에 "예상 포함" 표시 + 설명 한 줄 | balance.ts:141-149(PROJECTED 가 available 에 포함) |
| M9 | 조정 뒤 남는 연차가 음수가 되면 창 안에 경고 띠를 띄우고 "음수가 되는 것을 확인했습니다" 체크 뒤에만 저장 버튼이 켜진다. 막지는 않는다(켜기 전에 이미 쓴 연차를 빼는 용도) | adjust.ts 음수 검사 없음, hr_approval_hr2.ts:24 문구 |
| M11 | 신청 창의 휴가 종류는 `me/leave-balance` 의 `policies`(서버가 OFF 때 법정 정책을 뺌)만 쓴다. 사용량은 시간 하나로 입력: 하루짜리는 반차 4·하루 8 빠른 선택, 여러 날은 평일 수×8 자동 채움. **날짜를 바꾸면 사용 시간은 다시 제안값으로 바뀐다**(반차 4 를 고른 뒤 여러 날로 늘려 400 이 나는 길을 막음). 평일이 0 이면 칸을 비우고 "고른 기간에 평일이 없습니다." | balance.ts:183, requestRules.ts:79-81 |
| M13 | 본인 목록은 서버 `display_status` 로 라벨을 고른다. 관리자 목록은 승인 취소된 행을 서버가 기본으로 빼므로(buildList "cancelled_at" IS NULL) status 로 고르되 CANCELLED 는 "철회" | me/leave-requests/route.ts:41, resources/sql.ts:39-40 |
| W1 | 시간 표시는 `formatDaysAndHours`("N일 M시간", 8시간=1일) 하나. 입력만 시간 정수 | useLeaveBalance.ts |
| W2 | 폭 전환은 Tailwind `sm`(640px) 하나. 375 는 카드 세로·하단 고정 버튼, 1366 은 표·가로 배치 | — |
| W3 | 일반 직원은 `/hr` 에 못 들어온다(HrLayoutGate canViewHR). 본인 화면은 새 경로 `/[lang]/hr/my-leave` 로 만들고 HrLayoutGate 의 본인용 예외(contracts·mbo·wbs-timesheet)에 더한다. 메뉴는 인사 > 근태·휴가 묶음에 "내 연차" | HrLayoutGate.tsx:9-11, business.ts:108-116, categories.ts |
| W4 | 승인 행 펼침 잔여 미리보기는 하지 않는다(YAGNI, 서버 승인 검사가 최종) | — |
| W5 | `formatGrantBasis` 에 `LOW_ATTENDANCE_MONTHLY` = "출근율 80% 미만 월 개근분" 추가. LeaveGrantHistory 의 "소멸" → "사용 기간 끝" | leaveEntitlement.ts:9, 0073:43 |
| W6 | 오류 문구는 화면이 code 로 고른다(서버 message 를 보이지 않음). 문구 함수 하나(`leaveErrorText`)가 `t('문구')` 를 글자 그대로 부른다(동적 t(변수) 금지 — check_i18n.js:71) | errors.ts:17-27 V2Error.code |

## 1. 화면 → 파일
| ID | 화면 | 파일(새로 만들거나 바꿈) | 서버 |
|---|---|---|---|
| E1 | 내 연차 | `src/app/[lang]/hr/my-leave/page.tsx`(새), `src/components/hr/leave/MyLeaveClient.tsx`(새), 카드 `src/components/hr/leave/LeaveBalanceCards.tsx`(새, M1 도 씀) | GET /api/v2/hr/me/leave-balance |
| E2 | 휴가 신청 창 | `src/components/hr/HrLeaveFormModal.tsx`(다시 씀) | POST /api/v2/hr/me/leave-requests |
| E3 | 내 신청 | `src/components/hr/leave/MyLeaveRequests.tsx`(새) | GET /api/v2/hr/me/leave-requests · POST …/{id}/cancel |
| M1 | 직원별 연차 | `src/components/hr/LeaveSummaryCards.tsx`(다시 씀, default export·props 유지) | GET /api/v2/hr/leave-balance · GET /api/v2/r/leave-ledgers |
| M2 | 조정 창 | `src/components/hr/leave/LeaveAdjustModal.tsx`(새) | POST /api/v2/hr/leave-adjustments |
| M3 | 연차 설정 | `src/components/hr/LeavePolicyPanel.tsx`(다시 씀, named export·props 유지) | GET·PUT /api/v2/hr/leave-accrual/settings · GET /api/v2/r/leave-policies |
| M4 | 신청 처리 | `src/components/hr/HrLeaveTab.tsx`(다시 씀, props 유지), `src/components/hr/leave/LeaveCancelApprovedModal.tsx`(새) | POST /api/v2/r/leave-requests/{id}/transition · /cancel |
| 공통 | 잔여 훅·문구 | `src/hooks/hr/useLeaveBalance.ts`(껍데기 → 실제), `src/lib/hr/leaveErrorText.ts`(새), `src/lib/hr/leaveDisplay.ts`(새), `src/components/hr/LeaveGrantHistory.tsx`(문구), `src/locales/{ko,en,ja,zh}.json`(문구 추가) | — |

## 2. 공통 모듈 (레인 F 가 먼저 만든다)
### 2-1 `src/hooks/hr/useLeaveBalance.ts`
- `formatDaysAndHours` 는 그대로(JoinDateField 가 씀). `formatGrantBasis` 에 W5 라벨만 더한다. 옛 타입 `BucketBalance`·`LeaveBalanceData`(Firestore 모양, 쓰는 곳 없음)는 아래 PG 타입으로 바꾼다.
- `useLeaveBalance(opts: { employeeId?: string; asOf?: string; enabled?: boolean })` → `{ data, loading, errorCode, refetch }`.
  - `employeeId` 없으면 `GET /api/v2/hr/me/leave-balance`, 있으면 `GET /api/v2/hr/leave-balance?employee_id=`. `asOf` 가 있으면 `as_of=` 를 붙인다. **첫 조회는 asOf 없이** 부르고 응답 `today` 로 날짜 칸을 채운다(화면이 오늘을 만들지 않음). 날짜 칸 값은 `YYYY-MM-DD` 완성형일 때만 asOf 로 넘긴다.
  - 범위 헤더는 `useHrScope().context`(companyId·branchId)로 `v2Fetch` 를 부른다. `context.enabled` 가 false 면 부르지 않는다.
  - 실패하면 `errorCode` = `V2Error.code`(없으면 'NETWORK').
  - `data` 타입 `LeaveBalanceView`: employee_id, as_of, today, mode('OFF'|'HIRE_DATE'|'FISCAL_JAN1'), hired_on, last_day, last_day_source('CONTRACT'|'TERMINATED_ON'|null), contract_expired, mismatch, holidays_unavailable, monthly/annual(`BucketBalance`|null), grants(`GrantView[]`), policies?(`{id,code,name,accrual}[]`, 본인 응답만).
  - `BucketBalance`: policy_id, allocated_hours, adjusted_hours, used_hours, pending_hours, balance_hours, available_hours, period_start, period_end. `GrantView`: bucket('MONTHLY'|'ANNUAL'), grant_date, expire_date, hours, basis, status('FINAL'|'PROVISIONAL'|'PROJECTED'), reason, mismatch.
- `hasProjected(view, bucket)` = grants 중 그 bucket 이고 status PROJECTED 인 것이 있으면 true(M1).

### 2-2 `src/lib/hr/leaveErrorText.ts`
- `leaveErrorText(t: (k: string) => string, code: string | null | undefined): string` — 아래 §5 표를 switch 로. 모든 갈래가 `t('글자 그대로')`.
### 2-3 `src/lib/hr/leaveDisplay.ts`
- `leaveStatusLabel(t, status)` — SUBMITTED 제출 · APPROVED 승인 · REJECTED 반려 · WITHDRAWN 철회 · CANCELLED 승인 취소 · DRAFT 초안 · 그 밖은 원값.
- `adminLeaveStatusLabel(t, status)` — 관리자 목록용: CANCELLED 는 "철회", 나머지는 위와 같음(승인 취소 행은 목록에 안 옴).
- `weekdayCount(start, end)` — 두 날짜(포함) 사이 월~금 수. `Date.UTC(y, m-1, d)` + `getUTCDay()` 로 계산(`getDay()`·`new Date('YYYY-MM-DD')` 금지). 공휴일은 모른다.
- `suggestedHours(start, end)` — weekdayCount×8 이되 같은 날이면 최대 8(같은 평일 8, 같은 주말 0). 0 이면 화면은 칸을 비운다.

## 3. 화면별 기능
### E1 내 연차 (`MyLeaveClient` 의 첫 보조 탭)
- 행동: 기준일 바꾸기(as_of, 기본 응답 today) → 재조회. "휴가 신청" → E2. 보조 탭 "내 신청" → E3.
- 표시: `LeaveBalanceCards`(§3-공통). mode OFF 면 카드 대신 안내 + 신청 버튼은 그대로(비법정 휴가는 신청 가능).
- 오류: errorCode → leaveErrorText, 다시 시도 버튼.
### `LeaveBalanceCards` (E1·M1 공통, props `{ view: LeaveBalanceView; admin?: boolean }`)
- 연차(annual)·월차(monthly) 카드: 남은(balance) · 신청 가능(available) · 발생·조정·사용·신청 대기 · 사용 기간(period_start~period_end, null 이면 "-").
- balance_hours < 0 이면 값 옆에 "부족" 표시(색만으로 구분하지 않는다).
- hasProjected 면 "예상 포함" 표시 + "예정 부여가 들어 있어 확정 전 값입니다. 출근율 판정에 따라 줄 수 있습니다."
- 띠: contract_expired, mismatch, holidays_unavailable(§5 문구).
- admin 이면 입사일·마지막 재직일(출처: 근로계약 종료일/퇴사일) 줄.
- 부여 내역: `LeaveGrantHistory` 를 PG `GrantView[]` 를 받도록 다시 쓴다(props `{ grants }`, 지금 렌더하는 곳 없음). 줄: 부여일 · 연차/월차 · +N일 · 근거(formatGrantBasis) · 확정/잠정/예정 · (mismatch 면 "계산과 다름") · "사용 기간 끝 {expire_date}". "소멸" 글자 없음.
### E2 휴가 신청 창 (`HrLeaveFormModal`, props `{ isOpen, onClose, onSubmit }` — `mode` 제거)
- 열 때 Idempotency-Key 하나를 만든다(`crypto.randomUUID()`), 성공하면 새로 만든다. 다시 누르는 재시도는 같은 키(`v2Mutate` init.headers 로 넘김).
- 종류: `useLeaveBalance({ asOf: 완성된 시작일 또는 undefined, enabled: isOpen })` 의 `data.policies`(창이 닫혀 있으면 부르지 않는다). 법정(accrual STATUTORY_*) 은 이름 뒤에 " · 남은 {N일 M시간}"(available).
- 시작일·종료일(종료 min=시작, 시작을 바꾸면 종료가 비었거나 앞서면 시작과 같게).
- 사용 시간: 날짜가 바뀔 때마다 `suggestedHours` 로 다시 채운다(0 이면 비우고 "고른 기간에 평일이 없습니다."). 같은 날이면 "반차 4시간"·"하루 8시간" 버튼. 입력 type=number, **step 1·min 1 하나로**(브라우저 step 검사가 8·16 을 막지 않게), 단위 판정은 서버(LEAVE_UNITS_INVALID 문구).
- 법정 정책이면 안내 "하루는 1~8시간, 여러 날은 8시간 단위입니다. 주말·공휴일은 빼고 입력하세요." + "신청 후 남는 시간(예상) {available−units}". 음수면 "남은 연차보다 많습니다" 경고(제출은 서버가 판정).
- 제출: POST 본문은 키 4개 `{leave_policy_id, starts_on, ends_on, units}`(units 는 정수 문자열). 성공 → 토스트 "신청했습니다. 승인 전까지 제출 상태입니다." → onSubmit → 닫기.
- 오류: code → leaveErrorText 를 창 위 `role="alert"` 로. 입력값 유지.
- 종류 0개: "신청할 수 있는 휴가 종류가 없습니다. 인사 담당에게 문의하세요." 신청 버튼 비활성.
### E3 내 신청 (`MyLeaveRequests`)
- GET 목록 50건. 열: 문서번호·종류(policies 와 id 로 맞춤, 없으면 "지난 휴가 종류")·기간·시간(formatDaysAndHours(Number(units)))·상태(leaveStatusLabel(display_status)).
- display_status SUBMITTED 행만 "철회" → useConfirm "이 신청을 철회할까요? 철회하면 다시 신청해야 합니다." → POST cancel `{}` → 토스트 "철회했습니다." → 목록·잔여 재조회.
- APPROVED 행 보조문 "승인된 휴가 취소는 인사 담당에게 요청하세요."
- 오류 NOT_FOUND·INVALID_STATE 는 문구 + 목록 재조회.
### M1 직원별 연차 (`LeaveSummaryCards`)
- 직원 select(`useHrRows('employees')`) + 기준일 → `useLeaveBalance({ employeeId, asOf })` → `LeaveBalanceCards admin`.
- 원장 목록(`leave-ledgers?employee_id=`): 날짜·구분(ACCRUAL 발생·USE 사용·ADJUST 조정, reversal_of_id 있으면 "사용 되돌림")·시간·사유(reason).
- "연차 조정" 버튼 → M2(직원 선택·mode≠OFF 일 때만 활성).
- props `targetUid` 가 오면 그 member 의 직원을 먼저 고른다(지금 동작 유지).
### M2 조정 창 (`LeaveAdjustModal`, props `{ isOpen, employee:{id,name}, onClose, onSaved }`)
- 입력: 종류 라디오(연차 STATUTORY_ANNUAL / 월차 STATUTORY_MONTHLY, `fieldset`+`legend`), 날짜(기본 = M1 기준일, 없으면 M1 응답 today), 시간(정수, 0 금지, -2000~2000 — 서버 adjust.ts:14 와 같음, 본문 hours 는 숫자), 사유(1~500자, trim).
- 날짜가 정해지면 `useLeaveBalance({ employeeId, asOf: 날짜 })` 로 그 종류의 남은 시간·사용 기간을 보이고, "조정 후 남는 연차(예상)" = balance + 시간.
- 예상이 음수면 경고 띠 + 체크박스 "음수가 되는 것을 확인했습니다"(체크해야 저장 활성).
- 고지: D5 문구 + "저장한 조정은 지울 수 없습니다. 되돌리려면 반대 부호로 다시 조정하세요."
- POST `leave-adjustments` `{employee_id, accrual, event_date, hours, reason}` → 201 → 토스트 "조정했습니다." → onSaved.
### M3 연차 설정 (`LeavePolicyPanel`)
- GET settings → 방식 라디오 3(끔 OFF / 입사일 기준 HIRE_DATE / 1월 1일 기준 FISCAL_JAN1), 출근 기준 라디오 2(예외 기록 기준 EXCEPTION / 출퇴근 기록 기준 PUNCH), 시작일(started_on 또는 "아직 켜지 않음"), 법정 정책 유무, 잠김.
- locked 면 방식 라디오 비활성 + 띠 "연차 원장 기록이 있어 방식을 바꿀 수 없습니다. 출근 기준은 바꿀 수 있습니다."
- 저장: 바뀐 것이 있을 때만 활성. 방식을 OFF 아닌 값으로 바꾸면 useConfirm "켜면 오늘부터 연차가 법정 기준대로 생깁니다. 첫 연차가 기록되면 방식을 바꿀 수 없습니다. 진행할까요?". PUT 본문 `{mode, attendance_basis}` → 응답으로 화면 갱신 + 토스트 "저장했습니다."
- 고지: D5 문구 + "저장하면 연차 자동 계산 실행 계정이 지금 로그인한 계정으로 바뀝니다."
- 403(GET) → "권한이 없습니다." 만 보이고 라디오 숨김. 그 아래 기존 정책 목록은 유지.
### M4 신청 처리 (`HrLeaveTab`)
- 보조 탭(버튼 role="tab"): "신청 처리"(기본) · "직원별 연차"(`LeaveSummaryCards`) · "연차 설정"(`LeavePolicyPanel`, `canManageHr(appUser)` 일 때만 보임).
- 신청 처리: 조회 연월 + 목록(`useHrRows('leave-requests', leaveSchema)` 가 200건씩 끝까지 읽음 → 화면에서 거름: `starts_on <= 그 달 말일 && ends_on >= 그 달 1일`, 월 경계 휴가도 보임) → 직원 이름·종류 이름(leave-policies 와 id)·기간·시간·상태(adminLeaveStatusLabel).
- 버튼: DRAFT "제출"(옛 행) · SUBMITTED "승인"·"반려"(isDirectorOrAbove) · APPROVED "승인 취소"(isDirectorOrAbove) → `LeaveCancelApprovedModal`(사유 1~500자, 안내 "취소하면 이 신청은 목록에서 빠집니다. 법정 연차는 사용분이 되돌아갑니다.") → POST cancel `{reason}`.
- 성공 토스트: 승인 "승인했습니다." · 반려 "반려했습니다." · 승인 취소 "승인을 취소했습니다."(비법정은 복구가 없으므로 토스트에 연차 복구를 말하지 않는다)
- 오류: 목록 위 한 곳의 `role="alert"` 에 "{직원 이름}: {leaveErrorText(code)}"(재조회로 행이 사라져도 문구는 남는다), 그리고 항상 목록 재조회.
- "휴가 신청" 버튼 → E2(관리자 본인 신청).

## 4. 권한
- 화면은 숨김·비활성으로 돕기만 하고 최종 판정은 서버다(403 은 문구로 보인다).
- 본인 경로(me/*)는 권한 선언 없이 본인 직원만(PGR167-SRV §0). 관리자 경로: leave-balance read·leave_ledger, leave-adjustments create·leave_ledger(+직원 지점), settings read/manage·company_setting, transition approve/update·leave_request, cancel cancel·leave_request.
- 권한 판정은 공용 함수만(`canManageHr`, `hasPermission`) — view-inline-guard 가 custom_permissions 직접 읽기를 막는다.
- 알려진 한계: 화면 권한 함수(`src/utils/permissions/clientPermissions.ts:65` hasPermission·:187 canManageHr)는 옛 custom_permissions 키를 보고, 서버의 PG 권한(leave_request approve·company_setting manage·leave_ledger)과 1:1 이 아니다. 그래서 승인 버튼은 지금처럼 `isDirectorOrAbove`, 설정 탭은 `canManageHr` 로 보이고, 어긋나면 서버 403 → "권한이 없습니다." 를 그 자리에 보인다. 화면용 PG 권한 조회는 이 H 범위 밖(후속).

## 5. 문구 표 (레인 F 가 4개 언어 파일에 넣고, 다른 레인은 글자 그대로 쓴다)
### 5-1 오류 (leaveErrorText)
| code | 문구 |
|---|---|
| EMPLOYEE_NOT_FOUND | 직원 정보가 연결되지 않았습니다. 인사 담당에게 문의하세요. |
| LEAVE_RANGE_INVALID | 종료일이 시작일보다 앞설 수 없습니다. |
| LEAVE_UNITS_INVALID | 하루는 1~8시간, 여러 날은 8시간 단위로 입력하세요. |
| LEAVE_CROSSES_GRANT_PERIOD | 연차 사용 기간을 넘는 날짜입니다. 기간 안에서 나눠 신청하세요. |
| LEAVE_BALANCE_INSUFFICIENT | 남은 연차가 부족합니다. |
| LEAVE_PERIOD_CLOSED | 마감한 달이라 처리할 수 없습니다. |
| INVALID_LEAVE_POLICY | 이 날짜에는 쓸 수 없는 휴가 종류입니다. |
| LEAVE_TYPE_NOT_REQUESTABLE | 관리자가 등록하는 휴가 종류입니다. 인사 담당에게 문의하세요. |
| LEAVE_HOLIDAYS_UNAVAILABLE | 공휴일 정보를 받지 못해 지금은 처리할 수 없습니다. 잠시 뒤 다시 시도하세요. |
| LEAVE_SCOPE_MISMATCH | 신청의 지점이 직원 소속 지점과 다릅니다. 반려하고 직원이 다시 신청하게 하세요. |
| INVALID_STATE | 이미 처리된 신청입니다. 목록을 새로 불러왔습니다. |
| NOT_FOUND | 신청을 찾을 수 없습니다. 목록을 새로 불러왔습니다. |
| ALREADY_CANCELLED | 이미 취소된 휴가입니다. |
| CONFLICT | 처리할 수 없는 상태입니다. 이미 근태에 반영된 휴가일 수 있습니다. |
| LEAVE_ADJUST_SELF_FORBIDDEN | 본인 연차는 직접 조정할 수 없습니다. 다른 인사 담당에게 요청하세요. |
| FORBIDDEN | 권한이 없습니다. |
| LEAVE_ACCRUAL_OFF | 연차 자동 계산이 꺼져 있어 조정할 수 없습니다. |
| LEAVE_ADJUST_OUTSIDE_PERIOD | 이 날짜는 사용 기간 밖입니다. 기간 안의 날짜를 고르세요. |
| LEAVE_MODE_LOCKED | 연차 원장 기록이 있어 방식을 바꿀 수 없습니다. 출근 기준은 바꿀 수 있습니다. |
| LEAVE_SETTINGS_INVALID | 저장된 연차 설정을 읽을 수 없습니다. 관리자에게 문의하세요. |
| VALIDATION_ERROR | 입력을 확인하세요. |
| TRANSITION_NOT_ALLOWED | 이 상태에서는 할 수 없는 처리입니다. 목록을 새로 불러왔습니다. |
| (그 밖·NETWORK) | 처리하지 못했습니다. 잠시 뒤 다시 시도하세요. |

### 5-2 상태 라벨
제출 · 승인 · 반려 · 철회 · 승인 취소 · 초안

### 5-3 화면 문구 (줄마다 하나, 이미 ko.json 에 있는 키는 다시 넣지 않는다)
내 연차 · 내 신청 · 신청 처리 · 직원별 연차 · 연차 설정 · 기준일 · 연차 · 월차 · 남은 연차 · 신청 가능 · 발생 · 조정 · 사용 · 신청 대기 · 사용 기간 · 부족 · 예상 포함 ·
예정 부여가 들어 있어 확정 전 값입니다. 출근율 판정에 따라 줄 수 있습니다. ·
근로계약 종료일이 지났습니다. 계약 갱신이 입력되지 않으면 연차가 더 생기지 않습니다. ·
계산과 저장된 부여가 다른 항목이 있습니다. 인사 담당에게 확인하세요. ·
공휴일 정보를 받지 못해 일부 값이 늦게 반영될 수 있습니다. ·
회사가 연차 자동 계산을 켜지 않았습니다. 인사 담당에게 문의하세요. ·
입사일 · 마지막 재직일 · 근로계약 종료일 기준 · 퇴사일 기준 · 다시 시도 · 불러오는 중 ·
휴가 종류 · 시작일 · 종료일 · 사용 시간 · 반차 4시간 · 하루 8시간 · 신청 · 닫기 ·
하루는 1~8시간, 여러 날은 8시간 단위입니다. 주말·공휴일은 빼고 입력하세요. ·
신청 후 남는 시간(예상) · 남은 연차보다 많습니다 · 신청했습니다. 승인 전까지 제출 상태입니다. ·
신청할 수 있는 휴가 종류가 없습니다. 인사 담당에게 문의하세요. ·
문서번호 · 기간 · 상태 · 철회 · 지난 휴가 종류 · 신청 내역이 없습니다. ·
이 신청을 철회할까요? 철회하면 다시 신청해야 합니다. · 철회했습니다. ·
승인된 휴가 취소는 인사 담당에게 요청하세요. ·
직원 · 직원을 선택하세요 · 연차 조정 · 사용 되돌림 · 사유 · 원장 기록이 없습니다. ·
조정 후 남는 연차(예상) · 조정 후 연차가 음수가 됩니다. · 음수가 되는 것을 확인했습니다 ·
연차는 법정 기준만큼 자동으로 생깁니다. 더 주는 것은 조정으로 합니다. ·
저장한 조정은 지울 수 없습니다. 되돌리려면 반대 부호로 다시 조정하세요. ·
빼려면 음수, 더하려면 양수로 입력하세요. · 조정 저장 · 조정했습니다. ·
연차 계산 방식 · 끔 · 입사일 기준 · 1월 1일 기준 · 출근 기준 · 예외 기록 기준 · 출퇴근 기록 기준 ·
연차 계산 시작일 · 아직 켜지 않음 · 저장 · 저장했습니다. ·
켜면 오늘부터 연차가 법정 기준대로 생깁니다. 첫 연차가 기록되면 방식을 바꿀 수 없습니다. 진행할까요? ·
저장하면 연차 자동 계산 실행 계정이 지금 로그인한 계정으로 바뀝니다. ·
승인 · 반려 · 제출 · 승인 취소 · 승인 취소 사유 · 승인했습니다. · 반려했습니다. ·
승인을 취소했습니다. · 취소하면 이 신청은 목록에서 빠집니다. 법정 연차는 사용분이 되돌아갑니다. · 고른 기간에 평일이 없습니다. ·
이 달의 휴가 신청이 없습니다. · 출근율 80% 미만 월 개근분 · 사용 기간 끝 · 부여 내역 · 확정 · 잠정 · 예정 · 계산과 다름 · 남은 · 아직 부여된 연차가 없습니다. ·
선택하세요 · 권한이 없습니다. · 휴가 정책 · 휴가 신청 · 휴가 신청 내역 · 조회 연월 · 처리 · 직원 정보 없음 · 휴가 원장 · 현재
(정본은 시험 `src/lib/hr/leaveHStrings.test.ts` 의 STRINGS 배열 — 레인 F 가 만든다)

## 6. 데이터·정렬
- 화면이 새로 저장하는 값은 없다. 서버 응답 열만 쓰고 지어내지 않는다(반려 사유·승인자·정책 이름이 없는 곳은 비운다).
- 날짜는 서버 KST 날짜 문자열 그대로. 화면에서 `new Date().toISOString()` 으로 오늘을 만들지 않는다(기본 기준일은 응답 `today`, 조정 기본 날짜도 E1/M1 응답 today) — kst-guard.
- 같은 데이터를 쓰는 다른 앱 없음(코빌원 단일 앱, PG). 결재 작성 모달(ApprovalFormModal)의 휴가신청서는 PGR166 뒤 `HrLeaveFormModal mode="submit"` 으로 E2 를 연다(ApprovalFormModal.tsx:96-98) — 레인 R 이 `mode` 속성 줄만 지운다.

## 7. 레인 (owns 겹침 없음)
| 레인 | 맡는 파일 | 의존 |
|---|---|---|
| F 공통 | useLeaveBalance.ts, leaveErrorText.ts, leaveDisplay.ts, leave/LeaveBalanceCards.tsx, LeaveGrantHistory.tsx, locales 4개, docs/design/pg-leave-h/*, 시험 | 먼저 |
| E 본인 화면 | hr/my-leave/page.tsx, leave/MyLeaveClient.tsx, leave/MyLeaveRequests.tsx, HrLayoutGate.tsx, business.ts, categories.ts, topNavBreadcrumb.ts, 시험 | F |
| R 신청 창 | HrLeaveFormModal.tsx, ApprovalFormModal.tsx(mode 속성 한 줄), hrLeave.ui.test.tsx(초안 시험 :16-31 만 바꿈 — 전이 시험 :33-43 은 손대지 않음), 새 시험 hrLeaveSubmit.ui.test.tsx | F |
| A 신청 처리 | HrLeaveTab.tsx, leave/LeaveCancelApprovedModal.tsx, 시험 | F |
| B 직원별·조정 | LeaveSummaryCards.tsx, leave/LeaveAdjustModal.tsx, 시험 | F |
| S 설정 | LeavePolicyPanel.tsx, 시험 | F |

- 공용 목 `src/components/hr/__tests__/hrTestSupport.ts` 는 어느 레인도 고치지 않는다(`/api/v2/me`·`/api/v2/r/*` 밖은 throw). 새 시험은 각자 `vi.stubGlobal('fetch')` 로 경로를 받는다. 그래서 **닫힌 창·기본 보조 탭은 `/api/v2/hr/*` 를 부르지 않아야 한다** — `hrLeave.ui.test.tsx` 의 전이 시험(HrLeaveTab 렌더)이 A·R·B·S 모든 레인의 verify 에 들어간다.
- 각 레인 verify 에 `node scripts/check_i18n.js` 가 있다. F 가 문구를 먼저 넣으므로 F 병합 뒤 다른 레인을 띄운다.
