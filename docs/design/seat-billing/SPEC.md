# SPEC — 모듈별 좌석·직원 배정·추가 구매

## 0. 현황 (2026-10-03 코드 조사, 읽기 전용) — 경로는 `src/` 기준, `admin:` 은 COBIL-admin `src/`

| 항목 | 현재 상태 | 근거 |
|---|---|---|
| 가격 문서 | `SystemConfig/Pricing` 의 `seatIncluded{Core,Scm,Finance,Sales,Production,Hr,Approval,Qms}`(정수 0~1000)·`seatPrice*`(0~1,000,000). superAdmin 만 쓰기, 저장 때마다 `updatedAt` 기록 | `admin: pricing/route.ts:35-55,67,100-109,119` |
| 가격 기본값 | 필드 없으면 포함 5·가격 0. "가격 0 이면 구매 표시 안 함" | `admin: useSeatPricing.ts:54-59`, `AdminSeatPricingSection.tsx:87` |
| 고객앱 읽기 | 가격 문서는 로그인 사용자 읽기 가능, `seat*` 읽는 코드 0 | `firestore.rules:38-43`, `useBillingPricing.ts:32-38` |
| 정원 함수 | 체험·`trial_ends_at` 미래면 무조건 50(`ACTIVE` 결제 회사도). 모듈형 `5+활성×5+extra`. 레거시 5/10/15/9999 | `lib/planLimits.ts:27-34,47-117` |
| 만료 판정 | 서버 게이트의 `ACTIVE` 는 만료일을 안 본다(`CANCELED` 만). 클라이언트만 만료 시 `planType='FREE'` | `lib/subscription/trialRule.ts:82-84`, `contexts/auth/buildAppUser.ts:87-89` |
| 서버 모듈 게이트 | `verifyUser` 가 경로→모듈 표로 `checkCompanyModules(회사, 모듈들, role)` 만 호출 — **직원 단위 판정 없음**. `/api/companies`·`/api/settings`·`/api/portone` 등은 EXEMPT | `lib/api-auth.ts:172-173`, `lib/subscription/apiModuleGate.ts:5-26,98-120,138-190` |
| 화면 게이트 | 사이드바 `hasModule` → `hasModuleForUser`(회사 상태만), `SubscriptionGuard` 도 회사만 | `hooks/sidebar/useSidebarAuth.ts:52`, `hooks/sidebar/hasModuleForUser.ts:15-32`, `components/SubscriptionGuard.tsx:14-18` |
| 화면 잠금 | 회사 `maxStaff` 보다 `Users` 전수가 많으면 직급·가입일 하위 잠금 | `hooks/useCompanyLimitCheck.ts:20-47` |
| 체험 회사 생성 | `planType:'FREE'`, `subscriptionStatus:'TRIAL'`, `trial_ends_at`=+14일, `maxStaff:1`, `currentStaffCount:1`, `activeModules` 없음 | `auth/register-master/route.ts:70-75` |
| 카운터 | +1: `register-staff:125,154`, `companies/join:70-72` / −1: `leave-company:41-44` 뿐. revoke 는 `company_code:null` 만(`staff-update:80`), 탈퇴는 `status:'WITHDRAWN'`·`is_withdrawn` 만 세우고 `company_code` 유지(`withdraw:47-55`) | 각 파일 |
| 대기 초대 | 정원에 포함: `register-staff:138-149`, `import:111-146`, `reissue:66-86`. 초대 문서에 모듈 필드 없음(`import:156-162`). 순수 계산 `computeSeatUsage` | `lib/hr/staffInvites/inviteQuota.ts:22-43` |
| 직렬화 잠금 | 회사 문서 `invite_quota_rev` 증가로 동시 처리 충돌 | `register-staff:126`, `import:165`, `reissue:99`, `cancel:46` |
| 결제 준비 | `prepare-subscription` 이 `selectedModules` 로 서버 금액 계산, `PendingPayments/subscription_{uuid}` 생성. **`planType`·`selectedPlan` 미저장** | `portone/prepare-subscription/route.ts:44-116` |
| 결제 확정 | `verify`: planType 기본 `CUSTOM_MODULES`, `maxStaff=selectedPlan\|\|5`, `activeModules` 통째 교체(`:111-145`). 웹훅: planType 없으면 `'BASIC'`→`COMPANY_5`(`paymentProcessor.ts:72-75`). `pay-with-credits`: 상태·만료일·좌석 안 씀(`:119-126`). 웹훅이 이기면 `COMPANY_5` | 각 파일 |
| 자동갱신 | 갱신은 `company.maxStaff` 를 `selectedPlan` 으로, 직전 결제액 그대로. UI 는 빌링키 경로 미호출 | `paymentResolver.ts:55`, `webhook/route.ts:118-123` |
| 관리자 조정 | `maxUsers` 를 `maxUsers·maxStaff·staffLimit` 로 회사+전 직원 문서에 복사, `activeModules` 통째 교체 | `admin: update-subscription/route.ts:37,49,66-96` |

## 1. 데이터 모델

| 위치 | 필드 | 설명 |
|---|---|---|
| `Companies/{cc}` | `moduleSeats.{moduleId}={extra, extraUnitPrice, pricingVersion, bonus?}` | `extra` 구매(정수 0~500, 결제가 **대입**), `extraUnitPrice` 구매 시 단가 스냅샷, `pricingVersion` = 당시 가격 문서 `updatedAt` ISO(없으면 `'v0'`), `bonus` 관리자 무상(결제는 쓰지 않음). `activeModules` 와 별개 |
| 〃 | `seat_assignment_started_at` | 없으면 "구독 모듈 전부 배정" 호환 모드. `register-master` 가 생성 시 기록, 기존 회사는 첫 배정 저장에서 기록 |
| 〃 | `invite_quota_rev` | 기존. 좌석을 바꾸는 모든 트랜잭션이 증가 |
| `Users/{uid}` | `moduleAccess: ModuleId[]`, `module_access_updated_at/by` | 서버만 쓴다(`firestore.rules:394-397`) |
| `Companies/{cc}/StaffInvites/{id}` | `module_access: ModuleId[]` | 없으면 `[]`(옛 초대). 수락 시 `Users.moduleAccess` 로 복사 |
| `PendingPayments/{id}` | `planType`, `extra_seats:{m:n}`, `seat_unit_prices:{m:원}`, `seat_amount`, `pricing_version`, `idempotency_key` | 감사·개통용 |

폐기(읽기·쓰기 제거, 기존 값은 지우지 않음): `currentStaffCount`, `maxStaff`, `maxUsers`, `staffLimit`, `extraStaffSlots`. 캐시 `seat_limit` 은 만들지 않는다.

## 2. 순수 정책 — `lib/billing/seatPolicy.ts` (Firebase 의존 0)

```
state(company, now):  PERSONAL→FREE / 레거시 planType→LEGACY
   ACTIVE && (end==null||end>now) 또는 CANCELED && end>now → ACTIVE     // 만료일을 직접 본다
   TRIAL && trial_ends_at>now (ACTIVE 면 체험 무시) → TRIAL / 그 외 EXPIRED
seatModules: ACTIVE → activeModules 중 status ACTIVE|TRIAL / TRIAL → MODULE_CATALOG 판매 모듈 6개 / 나머지 없음
seatTable(company,pricing,now) -> { state, modules:{m:{included,extra,bonus,capacity}}, joinCap, enforceAssignment }
   included = pricing['seatIncluded'+대문자화(m)] ?? 5,  capacity = included + extra + bonus   (TRIAL 은 extra 무시)
   joinCap  = ACTIVE: Σcapacity + 5(미배정 신규 가입 완충) / TRIAL: Σincluded+Σbonus / LEGACY: 5·10·15·9999 / EXPIRED·FREE: 1
   enforceAssignment = state==='ACTIVE' && company.seat_assignment_started_at
effectiveAccess(user,company): master 이고 필드 없음 → 구독 전부 / 필드 있음 → 그 배열 / 필드 없음 && 시작 전 → 구독 전부 / 없음 && 시작 후 → []
canUseModule(user,company,m): role∈{master,admin} → 회사 구독 판정만 / 그 외 → 회사 구독 && (enforceAssignment ? m∈effectiveAccess : true)
tally(users,invites,table) -> {m:{assigned, pending}}: 탈퇴 제외 Users 의 effectiveAccess + 유효 초대(PENDING·미만료)의 module_access
```
- 날짜 변환은 `toEpochMs`(`trialRule.ts:23-50`)와 같은 방식, `now` 는 호출자가 주입. 대표 좌석: `effectiveAccess` 에 m 이 있으면 대표도 m 의 좌석을 쓴다(결제·설정만 쓰면 대표가 배정을 해제).
- 모듈 id↔가격 키 매핑은 테스트로 `MODULE_IDS` 8개와 1:1 단언. `getPlanLimits` 에서 `maxStaff` 삭제(기능 플래그 유지).
- 서버 로더 `seatPolicy.server.ts`: 가격 문서 1회 읽기(없음=기본값, **읽기 오류=500 fail-closed**), `loadSeatState(tx|db, cc)` = 회사 Users 전수(`company_code==cc`, `status!=='WITHDRAWN' && is_withdrawn!==true`)+PENDING 초대 → `tally`. 승인 대기 직원도 센다(자리 선점).

## 3. API

**GET `/api/company/seat-status`** (`verifyUser`, 회사 격리) →
`{state, joinCap, headcount, modules:{sales:{included,extra,bonus,capacity,assigned,pending,remaining,unitPrice,canBuy}}, assignmentStarted, me:{moduleAccess,usesSeat}}`. 결제 화면·직원 관리·배너가 쓴다. 직급 잠금(`blocked`)은 없다.

**POST `/api/companies/staff-modules`** (신규, `/api/companies` 는 게이트 EXEMPT `apiModuleGate.ts:14`; master·admin 만): 본문 `{assignments:[{uid, moduleAccess}]}`.
1. 검증: `moduleAccess` 는 `MODULE_IDS` 부분집합·중복 없음, 대상은 같은 회사·비탈퇴, 모듈은 **구독 중(seatModules)** 이어야 함. 위반 400 `INVALID_INPUT`/`MODULE_NOT_SUBSCRIBED`.
2. 트랜잭션: 회사·가격·Users 전수·PENDING 초대 읽기 → 적용 후 모듈별 `assigned+pending` 계산 → **증가한 모듈이 capacity 를 넘으면 409 `MODULE_SEAT_LIMIT{module,capacity,required}`**(이미 넘은 모듈이라도 증가하지 않는 저장은 허용 — 정리 저장 가능) → Users 쓰기 + 회사 `invite_quota_rev` 증가.
3. **첫 저장(`seat_assignment_started_at` 없음)**: 전체 격자가 필요 — 본문에 없는 비탈퇴 직원은 "구독 전부"로 확정 기록한 뒤 같은 검사를 한다. 통과하면 `seat_assignment_started_at` 기록. 이후 가입 직원은 `moduleAccess:[]` 로 생성(`join`·`register-staff` 일반 가입).

**서버 모듈 게이트**: `lib/api-auth.ts:172-173` 이 신규 `checkUserModules(회사코드, 모듈들, userData)` 를 호출 — 회사 구독 판정(`checkCompanyModules` 재사용, 17개 직접 호출부는 불변)에 `canUseModule` 을 더해 사유를 돌려준다: 403 `MODULE_NOT_SUBSCRIBED`(회사) / 403 `MODULE_NOT_ASSIGNED`(직원). 추가 읽기 0(회사 문서는 이미 읽고 `userData` 는 `verifyUser` 가 보유). 화면: `AppUser` 에 `moduleAccess`·`seatAssignmentStarted` 를 싣고 `hasModuleForUser`·`SubscriptionGuard` 가 같은 `canUseModule` 호출.

**직원 유입**: `staff-invites/import` 본문에 `moduleAccess`(배치 공통, 필수) → 미리보기·확정에서 `assigned+pending+adding` ≤ capacity 를 모듈별로 검사(`SEAT_LIMIT{module}` 400, 기존 코드 유지), 초대 문서에 `module_access` 기록. `reissue`(만료 초대 부활)는 그 초대의 모듈만 재검사. 초대 수락(`register-staff:117-127`)은 예약됐으므로 검사 없이 `Users.moduleAccess` 복사. 일반 가입·`join` 은 `joinCap` 만 본다(`headcount+pending ≥ joinCap` → 403 `LIMIT_EXCEEDED`, 코드명 유지 `useRegisterStaffForm.ts:106`; 만료면 `reason:'SUBSCRIPTION_EXPIRED'`).

**POST `/api/portone/prepare-subscription`**: 본문 `{selectedModules, extraSeats:{모듈:n}}`, 헤더 `Idempotency-Key`(영숫자·하이픈 8~64자, `finance/aging/journal/route.ts:40-42`).
1. `n` 은 정수 0~500, 키는 `selectedModules` 에 선택된 모듈만(아니면 400 `EXTRA_SEATS_INVALID`). `n≥1` 인데 `seatPrice_m=0` → 409 `EXTRA_SEATS_NOT_FOR_SALE{module}`.
2. 금액 = 모듈 `discountedPrice`(묶음 할인은 모듈 기본료에만, `subscriptionPricing.ts:116-121`) + `seatAmount=Σ n×seatPrice_m`(할인 없음). `computeSubscriptionTotal` 에 `extraAmount` 인자 추가(기본 0, 기존 호출 불변), 크레딧은 합계에 적용. 클라이언트 금액은 읽지 않는다.
3. **구매 후 정원 검사**: 선택 모듈마다 `capacity'=included+n+bonus ≥ assigned+pending`(호환 모드는 "전부 배정" 간주 = 비탈퇴 직원 수), 선택 해제 모듈은 제외. 부족하면 409 `SEAT_BELOW_ASSIGNED{module,requiredExtra}`.
4. `PendingPayments/subscription_{key}` 를 `create`: 같은 키·같은 본문·`PENDING` 이면 같은 `paymentId`, 본문이 다르면 409 `IDEMPOTENCY_KEY_REUSED`. `planType:'CUSTOM_MODULES'`·`extra_seats`·`seat_unit_prices`·`pricing_version` 저장.

**결제 확정 통일**: `lib/billing/applySubscriptionPayment.ts` `(tx,{pending,now,endDate})` — `planType=pending.planType??'CUSTOM_MODULES'`, `subscriptionStatus:'ACTIVE'`, 만료일, `activeModules`, 선택 모듈마다 **필드 경로 대입** `moduleSeats.{m}.extra/extraUnitPrice/pricingVersion`(해제 모듈은 `extra:0`, `bonus` 불변), 첫 개통에 `seat_assignment_started_at` 이 없고 회사가 신규(대표 외 직원 0)면 기록. `maxStaff` 안 씀. `verify`·웹훅(기본값 `'BASIC'` 제거)·`pay-with-credits`(본문 `extraSeats` 추가, 상태·만료일을 처음 기록)가 호출. 금액 대조·`PendingPayments.status`·`processedPayments` 멱등은 그대로(`verify:89-93`). `subscribe`·`upgrade` 는 `maxStaff` 쓰기만 삭제(`subscribeTransaction.ts:64,77`, `upgrade/route.ts:113,125`).

**관리자앱**: `update-subscription` 은 `maxUsers` 대신 `moduleSeats:{id:{extra?,bonus?}}` 를 받아 필드 경로로 대입(수기 `extra` 는 `pricingVersion:'ADMIN'`), `maxUsers·maxStaff·staffLimit` 복사·Users 전파(`:73-75,88-96`)와 `companies/[code]/route.ts:9,66-69` 의 `maxStaff` 허용 제거. 복사 `lib/seatPolicy.ts` 로 `CompaniesTable:156`·`CompanySubscriptionTab:77`·`users/page.tsx:50-55`(편입 판정=`joinCap`) 표시. 가격 저장 전 "새 포함 인원 < 현재 배정인 회사" 경고(읽기 전용).

## 4. 오류 코드

| code | HTTP | 발생 |
|---|---|---|
| MODULE_NOT_SUBSCRIBED / MODULE_NOT_ASSIGNED | 403 | 게이트: 회사 미구독 / 직원 미배정 |
| MODULE_SEAT_LIMIT | 409 | 배정으로 모듈 좌석 초과(`module,capacity,required`) |
| SEAT_BELOW_ASSIGNED | 409 | 구매 후 정원 < 현재 배정+대기(모듈 축소·추가 인원 축소 포함) |
| EXTRA_SEATS_INVALID / EXTRA_SEATS_NOT_FOR_SALE | 400 / 409 | 정수 아님·범위·미선택 모듈 / 단가 0 |
| LIMIT_EXCEEDED(기존) / SEAT_LIMIT(기존) | 403 / 400 | 가입·join 의 `joinCap` / 초대의 모듈 좌석 |
| IDEMPOTENCY_KEY_REQUIRED / IDEMPOTENCY_KEY_REUSED | 400 / 409 | 헤더 없음 / 같은 키 다른 본문 |
| 500 | 500 | 가격 문서 읽기 오류(fail-closed). 문서 없음은 기본값 |

## 5. 변형 입력 (vitest — 실패 케이스는 모든 `set/update/create` 0회 단언)

| # | 입력 | 기대 |
|---|---|---|
| 1 | 모듈 1개(영업) 포함 5 | 영업 5석, 회계 화면 403 `MODULE_NOT_SUBSCRIBED` |
| 2 | 영업 5+3, 회계 5, bonus 1 | 영업 8·회계 5(+bonus 는 해당 모듈만) |
| 3 | 영업 8석 중 8 배정 후 9번째 / 회계 배정 | 409 `MODULE_SEAT_LIMIT`·쓰기 0 / 통과 |
| 4 | 직원 영업만 배정, 회계 API / 대표·platform admin | 403 `MODULE_NOT_ASSIGNED` / 통과 |
| 5 | 호환 모드(필드 없음) 직원 / 첫 저장 부분 격자 | 구독 전부 허용 / 누락 직원 "전부"로 확정 후 초과면 409 |
| 6 | 대기 초대(영업) 2건 → 수락 | 영업 remaining −2 → 수락 후 합계 불변 |
| 7 | 체험 중 / 체험 만료 | 배정 강제 없음·`joinCap` 30 / `joinCap` 1·가입 403 `SUBSCRIPTION_EXPIRED`·기존 직원 유지 |
| 8 | `ACTIVE` 인데 `trial_ends_at` 미래 / `ACTIVE`·만료일 어제 | 체험 무시 / `EXPIRED` |
| 9 | 추가 3석 결제(영업) | 금액=모듈+3×영업단가(할인 없음), verify 후 `moduleSeats.sales.extra=3`·단가·버전 스냅샷, 같은 `paymentId` 2회·웹훅 중복 → 1회분 |
| 10 | 추가 5→2 축소 / 영업 해제 결제 | 배정 여유면 통과·아니면 409 `SEAT_BELOW_ASSIGNED{requiredExtra}` |
| 11 | 위조: `extraSeats` -1·1.5·"3"·9999·미선택 모듈 키, 본문 `amount`, 포트원 결제액 변조, 단가 0 | 400/409, 쓰기 0, 금액은 서버값만 |
| 12 | 웹훅이 verify 보다 먼저 | planType `CUSTOM_MODULES`, 좌석 동일 |
| 13 | 결제 후 관리자 `bonus` / 관리자 `extra` 수기 | bonus 불변 / `pricingVersion:'ADMIN'`, `activeModules` 덮어써도 `moduleSeats` 유지 |
| 14 | 포함 인원 5→3(관리자) | 다음 판정부터 3, 초과 모듈은 신규 배정만 막힘·기존 유지 |
| 15 | revoke·탈퇴·leave 직후 / 승인 대기 직원 | 좌석 즉시 반환 / 센다 |
| 16 | 동시 배정 2건(마지막 1석) | 한 건만 통과(`invite_quota_rev` 충돌) |
| 17 | 가격 문서 없음 / 읽기 오류 | 기본값(5·0) / 500 |
| 18 | 골든 표 `seatPolicy.golden.json` | MY-DB·관리자앱 vitest 가 같은 표 통과 |

공통: `getPlanLimits(...).maxStaff===undefined` 단언(옛 호출부 잔존 방지), 부재는 grep 이 아니라 동작 테스트로.
