# 기능명세 — 모듈 구매 즉시 개통 + 모듈 간 연결 (PGR65)

> PRD: `docs/design/module-activation/PRD.md`. 이 문서의 파일:줄은 2026-11-12 `rebuild/pgr35-all` d1d3ebf6 기준.

## 0. 진실의 원천 (결정)
- **서버 판정 = `app.company_feature_module`**(W4 묶음 18개 행, `db/migrations/0037_feature_modules.sql:4-18`). 서버 가드(`src/server/modules/checkModule.ts:11-26`)와 연결 장치가 이것만 본다.
- **화면 판정 = `app.entitlement`**(판매 모듈 8개, `src/server/billing/profile.ts:31-70` → `appUser.activeModules` → `src/components/SubscriptionGuard.tsx:22-28`). 화면은 지금 구조를 그대로 둔다.
- 두 표는 **한 함수**(`app.apply_module_purchase`, 아래 F1)만 함께 쓴다. 따로 쓰는 경로는 만들지 않는다. 일치 여부는 시험 T1-4가 확인한다.
- 왜 W4 표인가: entitlement는 subscription·plan_version에 묶여 있어 시험 회사마다 구독 사슬을 만들어야 한다. W4 표는 (company, module, enabled) 한 줄이고, 운영자 끄기(`set_company_feature_module`)와 그 시험(`tests/pg/wl4_modules.test.ts:117-129`)이 이미 있다.

## F1. 결제 확정 시 즉시 개통
- **목적**: 결제가 PAID가 되는 트랜잭션 안에서 선택 모듈을 연다.
- **입력**: `payment.quote_snapshot.modules: string[]`(판매 모듈 id, 소문자. core 필수).
- **처리**:
  1. 견적 입력 확장: `src/server/billing/schemas.ts:4` quoteInputSchema에 `modules`(선택, 판매 모듈 id 배열, `MODULE_CATALOG`의 sellable id만 허용)를 추가한다.
  2. `src/server/billing/quote.ts` calculateQuote가 modules를 받으면 금액을 `src/server/billing/modules/moduleQuote.ts` calculateModuleQuote로 계산하고, 반환값에 `modules`를 담는다. `src/server/billing/payments/prepare.ts:79`가 quote 전체를 snapshot에 저장하므로 저장 코드는 바꾸지 않는다.
  3. `src/server/billing/payments/effects.ts:10` PaymentRow 타입에 `modules?: string[]`를 추가한다. applyPaid(`:14-56`)에서 subscription 갱신 뒤 modules가 있으면 `SELECT app.apply_module_purchase($company, $modules, $endsOn)`을 호출한다.
  4. 새 마이그레이션 `app.apply_module_purchase(p_company_id uuid, p_modules text[], p_valid_to date) returns text[]`:
     - SECURITY DEFINER, search_path 고정.
     - `p_company_id = app.current_company_id()`가 아니면 42501 `COMPANY_MISMATCH`.
     - 판매 모듈 id 검증. 대응표 밖 값이면 22023.
     - 대응표의 W4 id마다 upsert(enabled=true, access_mode='ON').
     - entitlement 행 INSERT(feature_code=판매 모듈 id, valid_from=now, valid_to=p_valid_to). 같은 결제의 재실행은 ON CONFLICT DO NOTHING이다.
     - 이번에 **새로** 켜진 연결 id 목록을 계산해 outbox `modules_activated`(payload: modules, newLinks)를 INSERT하고 반환한다.
     - grant는 cobil_app.
- **출력**: 없음(applyPaid 결과 그대로).
- **예외**: 함수 실패 시 applyPaid 트랜잭션 전체가 롤백되고 결제는 PAID가 되지 않는다(재조회·웹훅이 다시 시도한다). 기존 `set_company_feature_module`(운영자 전용)은 바꾸지 않는다.
- **권한**: 결제 확정 경로(웹훅 actor_member_id 세션, `src/app/api/v2/billing/payments/webhook/route.ts:41-50`)만 호출한다.
- **데이터**: `app.company_feature_module`에 `access_mode text not null default 'ON' check (access_mode in ('ON','READ_ONLY'))` 컬럼을 추가한다.

## F2. 서버 전 구간 모듈 검사
- **목적**: 산 모듈의 라우트만 통과시킨다.
- **처리**:
  1. 새 파일 `src/server/modules/routeModuleMap.ts`: v2 경로 접두어 → W4 id 표. 늘 켜짐(C, B, Z, X, AD)도 표에 적는다.
  2. `src/server/http/defineRoute.ts:68-71,90-91`: 정의에 `module:`이 없으면 요청 pathname으로 표를 찾는다. 못 찾으면 403 `MODULE_UNMAPPED`(fail-closed).
  3. `src/server/modules/readModules.ts`:
     - 행이 없으면 **꺼짐**으로 바꾼다(지금 `:16-31` 기본 true, `:52` 미등록 통과, `:56` `!== false`).
     - 늘 켜짐 id는 행과 상관없이 켜짐이다.
     - 42P01(표 없음)은 켜짐이 아니라 503 `MODULE_STATE_UNAVAILABLE`이다.
  4. `checkModule.ts`: access_mode가 READ_ONLY이면 GET/HEAD만 통과하고 나머지는 403 `MODULE_READ_ONLY`.
  5. `src/server/modules/catalog.ts` defaultEnabled는 늘 켜짐 5개만 true로 한다.
- **예외**: cron 라우트(`/api/v2/cron/**`)는 X(늘 켜짐)이고, 회사별 처리 안에서 hasModules로 거른다.
- **시험이 깨지지 않게**: PG 시험 globalSetup(새 파일 `tests/pg/setup/grantAllModules.ts`, `vitest.pg.config.mts`의 `globalSetup`)에서 migrate 뒤 **시험 DB에만** 트리거 `test_grant_all_modules`(AFTER INSERT ON app.company → W4 18행 enabled/ON)를 만든다. 마이그레이션에는 넣지 않는다. 게이트 시험은 자기 회사 행을 지우거나 끄고 검증한다.

## F3. 연결 장치
- **목적**: 관련 모듈을 모두 가졌을 때만 연결 단계를 실행한다.
- **처리**:
  1. 새 순수 모듈 `src/lib/subscription/moduleLinks.ts`: 연결 카탈로그 `[{id:'L1', requires:['sales','scm'], labelKey}, {id:'L2', requires:['scm','finance']}, {id:'L3', requires:['approval','sales']}, {id:'L4', requires:['production','sales']}]`와 판매 모듈→W4 대응표. 서버·화면이 같은 파일을 쓴다.
  2. 새 서버 함수 `src/server/modules/hasModules.ts` `isLinkEnabled(client, companyId, linkId)`: requires의 W4 id가 전부 enabled이고 access_mode='ON'이면 true.
  3. 지점 적용(꺼지면 그 단계만 건너뛰고 본 동작은 성공):
     - L2: `src/server/logistics/w4/shipment.ts:89,165` createSalesJournalEntry 호출 앞.
     - L1: `src/server/logistics/w4/reservation.ts`(수주 기준 예약 진입), `shipment.ts:96,184`(수주 상태 갱신).
     - L3: `src/server/engines/approval/completion.ts:44` processApprovedOrder 호출 앞. 꺼져 있으면 발주는 DRAFT로 남는다.
     - L4: `src/server/purchasing/shortage.ts:6` createRequisitionFromShortage 진입. 꺼져 있으면 409 `LINK_DISABLED`(사용자가 직접 누르는 동작이라 거부가 맞다).
- **출력**: 건너뛴 경우 응답에 `skippedLinks: ['L2']`를 넣는다. 화면은 이 값으로 안내를 띄운다.

## F4. 소급 연결
- **목적**: 새로 켜진 연결을 과거 데이터에 적용한다.
- **처리**: 새 cron 라우트 `src/app/api/v2/cron/module-backfill/route.ts`가 outbox `modules_activated`를 FOR UPDATE SKIP LOCKED로 집어 처리 완료로 표시한다(기존 outbox 처리 표시 방식을 따른다).
  - L2: `shipment.status='SHIPPED' AND NOT EXISTS (journal_entry where source_type='SHIPMENT' and source_id=s.id and cancelled_at is null)`인 출하를 대상으로 한다(`db/migrations/0001_init.sql:866-877,1512-1513`).
    - 전표 날짜는 출하일이다. `src/server/finance/w4/period.ts:12-29` assertOpenDate가 PERIOD_CLOSED이면 오늘(KST)로 바꾸고 적요 앞에 `[소급 생성]`을 붙인다.
    - createSalesJournalEntry(`src/server/finance/createSalesJournalEntry.ts:26,49`가 지금 todayKst 고정)에 `postingDate?`와 `memoPrefix?` 인자를 추가한다. 기존 호출 2곳은 인자 없이 그대로 둔다.
    - 멱등 키 `shipment:<id>:journal`(`:50`, unique `0001_init.sql:1519`) 충돌은 건너뛴다.
  - L3: approval_instance.status='APPROVED'이고 document_type이 PO/PURCHASE_ORDER이며 purchase_order.status='DRAFT'인 건마다 processApprovedOrder(`src/server/purchasing/approval.ts:30-57`)를 실행한다.
  - L1·L4: 따로 실행할 것이 없다. 게이트가 열리면 미완료 수주(APPROVED·PARTIALLY_FULFILLED, `0001_init.sql:513`)와 PENDING 추천이 그대로 대상이 된다. 이미 끝난 건(FULFILLED, 처리된 추천)은 다시 실행하지 않는다.
- **예외**: 한 건 실패는 그 건만 기록(실패 수·첫 오류)하고 나머지는 계속한다. 이벤트는 실패 건이 있으면 재시도 대상으로 남긴다(최대 3회 후 실패 고정, 운영자 확인).
- **권한**: cron 비밀 헤더(기존 cron 라우트 방식 그대로). 회사별 처리는 그 회사 컨텍스트(withRequest)로 한다.

## F5. 구매 안내 (화면)
- `src/app/[lang]/settings/billing/components/tabs/SubscriptionModuleTab.tsx`: 모듈 체크가 바뀔 때 `moduleLinks.ts`로 계산해 두 목록을 보여 준다.
  - "켜질 연결": 보유 + 선택으로 requires를 모두 채우고 지금은 꺼진 연결.
  - "더 사면 켜질 연결": requires 중 하나만 빠진 연결과 빠진 모듈 이름.
- 결제 버튼: 모듈 구매는 `/api/v2/billing/payments/prepare`(modules 포함)로 보낸다. 지금 `src/app/[lang]/settings/billing/components/useBillingPaymentActions.ts:108` `/api/portone/prepare-subscription`은 옛 구독 경로라서 모듈 구매 분기만 v2로 바꾼다. 옛 라우트 파일은 지우지 않는다.
- 결제 완료 화면: 응답 또는 프로필 재조회로 "지금 켜진 연결" 목록을 보여 준다.
- 보유 모듈은 `appUser.activeModules`(ACTIVE/TRIAL)로 판단한다.

## F6. 해지·정지 시 읽기 전용
- 새 마이그레이션 함수 `app.set_company_modules_access(p_company_id uuid, p_mode text)`(SECURITY DEFINER, 회사 일치 검사): 늘 켜짐이 아닌 행 전체의 access_mode를 바꾼다.
- 호출 지점:
  - 자동결제 최종 실패 SUSPENDED 전이(`src/server/billing/autopay/renewal.ts:119-133`)에서 READ_ONLY로 바꾼다.
  - 결제 PAID(F1)에서 다시 ON으로 바꾼다.
  - 운영자 환불·해지(`apps/admin/src/server/refunds.ts`)는 이번 범위가 아니다. 다음 계약 후보로 남긴다.
- renewal.ts:138 예외 경로(errors++만, 상태 전이 없음)에 renewal_attempts +1과 next_attempt_at을 넣어 무한 재시도를 막는다(결정 ⑤ 연계).

## 데이터 변경 요약
| 대상 | 변경 |
|---|---|
| app.company_feature_module | access_mode 컬럼 |
| 새 함수 | apply_module_purchase, set_company_modules_access |
| outbox_event topic | modules_activated(새 값) |
| entitlement | 결제로 INSERT되는 경로가 새로 생김 |

## 권한
- 구매: 결제 권한자(기존 v2 prepare 권한 그대로).
- 개통·소급: 시스템(결제 확정·cron).
- 운영자 끄기: 기존 `set_company_feature_module` 그대로.

## 양쪽 정렬
- 관리자 앱(`apps/admin`)의 회사 모듈 화면이 company_feature_module을 읽거나 쓰면 access_mode를 표시만 하고 쓰지 않는다. 계약 작성 전에 grep으로 확인한다.
- 화면(entitlement)과 서버(W4) 일치는 시험 T1-4로 묶는다.

## 시험 (계약에 그대로 옮긴다)
- **T1-1**: sales만 보유 → POST `/api/v2/logistics/...` 403 MODULE_DISABLED, 쓰기 0건.
- **T1-2**: scm 결제 확정(웹훅 경로) 직후 같은 회사 GET `/api/v2/logistics/...` 200.
- **T1-3**: 같은 결제 웹훅 2회 → entitlement·W4 행·outbox modules_activated 각 1건.
- **T1-4**: apply_module_purchase 뒤 entitlement의 판매 모듈 집합 = W4 enabled 집합을 대응표로 되돌린 집합.
- **T1-5**: 다른 회사 id로 apply_module_purchase 호출 → 42501, 쓰기 0건.
- **T2-1**: `src/app/api/v2/**/route.ts` 전부가 routeModuleMap으로 해석된다(해석 안 되는 파일 0개).
- **T2-2**: 표에 없는 경로 → 403 MODULE_UNMAPPED.
- **T2-3**: READ_ONLY 회사 GET 200, POST 403 MODULE_READ_ONLY, 쓰기 0건.
- **T2-4**: 행 없는 회사 + 늘 켜짐 경로(`/api/v2/billing/...`) 200.
- **T3-1**: scm·finance 중 finance 없음 → 출하 성공, journal_entry 0건, 응답 skippedLinks에 L2.
- **T3-2**: 둘 다 보유 → 전표 1건.
- **T3-3**: L3 꺼짐 → 결재 승인 후 발주 DRAFT 유지. 켜짐 → ISSUED.
- **T3-4**: L4 꺼짐 → 409 LINK_DISABLED, 구매요청 0건.
- **T4-1**: 전표 없는 SHIPPED 출하 2건(1건은 마감월) → 소급 후 전표 2건. 마감월 건은 오늘 날짜에 적요 `[소급 생성]`.
- **T4-2**: 소급 2회 실행 → 전표 2건 그대로.
- **T4-3**: FULFILLED 수주·처리된 추천은 소급 대상에서 0건.
- **T4-4**: 승인 + DRAFT 발주 1건, 승인 + ISSUED 1건 → 소급 후 DRAFT 건만 ISSUED, 나머지 변화 없음.
- **T6-1**: 자동결제 4회 실패 → access_mode READ_ONLY, 재결제 PAID → ON.
- **T6-2**: renewal 예외 경로 1회 → renewal_attempts +1.

---

## 검수 반영 (2026-11-12, opus 적대 검수) — **이 절이 위 절보다 우선한다**

### R1. 결제 확정 (F1 수정)
- PAID 를 만드는 함수는 applyPaid 하나다(`effects.ts:16-24`). 호출 경로는 verify(`verify/route.ts:11`)·웹훅(`webhook/route.ts:57-60`)·재조회 cron(`reconcile.ts:55-58`)·자동결제(`renewal.ts:114-115`) 넷이고, 모두 `confirmPayment`를 거친다. SPEC F1의 "웹훅만 호출"은 틀린 내용이라 폐기한다.
- 함수 시그니처는 `app.apply_module_purchase(p_company_id uuid, p_subscription_id uuid, p_modules text[], p_valid_to date)`로 바꾼다. entitlement는 `subscription_id not null`이고 unique 키가 (company, subscription, feature, valid_from)이기 때문이다(`0001_init.sql:2762,2767`).
- **modules = 구매 후 보유 전체 집합**(이번 추가분만이 아니다). 함수 처리:
  - 집합에 있는 판매 모듈은 entitlement를 valid_to=p_valid_to로 만들고, W4 행은 ON으로 둔다.
  - 집합에 없는 판매 모듈은 W4 행을 enabled=false로 바꾼다.
- 자동결제 갱신: `renewal.ts:72` calculateQuote와 `:92` snapshot에 직전 snapshot의 modules를 그대로 넘긴다.
- applyPaid는 modules 유무와 상관없이 PAID 직후 `set_company_modules_access(company,'ON')`을 항상 부른다(정지 해제).
- 판매 모듈 feature_code entitlement는 apply_module_purchase만 쓴다. `bootstrap.ts:56-73`은 판매 모듈 8개 코드를 건너뛰고 한도형(maxStaff·maxLists)만 쓰게 바꾼다.
- 중간 추가 구매 금액: **사장님 결정 대기(Q1)**.

### R2. 서버 모듈 판정 (F2 수정)
- 판정 순서는 셋이다.
  1. 라우트 정의의 `module:`
  2. 리소스 단위 판정(아래)
  3. 접두어 표
- 셋 다 없으면 403 `MODULE_UNMAPPED`다. 대리 접속 경로(`defineRoute.ts:66-73`)와 일반 경로(`:90-91`) 두 곳 모두에 넣는다.
- `definePortalRoute`(`src/server/portal/definePortalRoute.ts:9`)도 U 판정을 넣는다(portal 11개).
- 리소스 단위 판정:
  - `r/[resource]`: 리소스 정의에 `module` 필드를 넣는다. 도메인 64개를 W4 id에 대응시킨다.
  - `d/[doc]`: 문서 header에 `module`을 넣는다(`d/[doc]/route.ts:16`).
  - `imports/**`·`exports/**`·`import-presets`: 본문의 대상 리소스로 판정한다.
- 접두어 표 확정 (PRD 대응표 보충):

| 경로 | W4 |
|---|---|
| shipments, logistics | L |
| sales-orders, sales, crm | S |
| purchasing | P |
| journal-entries, ledger, exchange-rates, finance | F |
| stock-receipts, inventory | I |
| edi, trade | T |
| analytics, ai | D |
| legal-holds, destruction-jobs, operations/destruction-jobs | Z |
| files/** | Z(늘 켜짐 — 첨부는 모든 모듈 공용) |
| me, onboarding, invites, impersonation | C(늘 켜짐) |
| recruiting/public/* | 토큰 회사의 H |
| engines/approval | A |
| engines/attendance, engines/payroll | H |
| engines/bankrec·budget·depreciation·vat·withholding·openitem·valuation | F |
| engines/mrp·crp·costing | N |
| cron/** | X(회사별 처리 안에서 isLinkEnabled·모듈 검사) |

- T2-1은 경로 해석만 보는 것이 아니다. **실제 요청 1건씩**(라우트별 대표 GET)에 행 없는 회사로 403, 대응 모듈 행이 있는 회사로 403 아님을 확인한다. portal·r·d 포함.

### R3. 시험 DB 전 모듈 부여 (F2 시험 방식 교체)
- globalSetup 트리거는 동작하지 않는다. PG 시험 87개 파일이 파일마다 CREATE DATABASE + migrate()를 한다(예: `tests/pg/db.test.ts:21-25`).
- 대신 `scripts/db/migrate.mjs`의 migrate() 끝에서 `process.env.COBIL_TEST_GRANT_ALL_MODULES === '1'`일 때만 SECURITY DEFINER 트리거 함수 + `AFTER INSERT ON app.company` 트리거를 만든다. 이 env는 `vitest.pg.config.mts` test.env에만 넣는다.
- 운영·스테이징 배포 스크립트와 `.env*`에 이 변수가 없음을 시험(문자열 검사)으로 고정한다.

### R4. 소급 cron (F4 수정)
- outbox_event 상태 컬럼(`0001_init.sql:1497-1501`)을 쓴다: PENDING→LEASED(leased_until)→DELIVERED. 실패는 RETRY(attempt_count+1, available_at 지연)이고, 3회면 DEAD다.
- **topic='modules_activated' 필터는 필수**다. idempotency topic이 같은 컬럼을 쓰기 때문이다(`idempotency.ts:45,97`).
- outbox_event에 회사 RLS가 있다(`0001_init.sql:3890-3895`). 그래서 SECURITY DEFINER 수령 함수 `app.claim_module_activation_events(p_limit int)`로 회사를 가로질러 집는다. payload에 actor_member_id를 넣고, 회사별 처리는 withRequest(그 actor, 그 회사)로 한다.
- 기존 `cron/outbox-relay`는 옛 OutboundTransactions 표를 읽으므로 충돌하지 않는다(`outboxPostgresRelay.ts:19-24`).
- 등록: `src/app/api/v2/cron/subscription-renewal`과 같은 방식으로 `src/app/api/v2/cron/module-backfill`을 만든다. DEAD 건은 관리자 앱 cron 감시 화면(docs/design/admin/cron-monitor)에 표시한다. 다음 계약 후보다.

### R5. L1 주문→출하 (F3 수정)
- v2 출하는 반드시 수주를 거친다(`shipment.ts:26,162`, `picking.ts:11`, `reservation.ts:43`).
- 꺼짐 동작: 수주를 참조하는 출하 생성(`shipment.ts:26`)·피킹(`picking.ts:11`)은 409 LINK_DISABLED다. 이미 만들어진 출하의 확정과 수주 상태 갱신(`:96,:184`)은 막지 않는다.
- SCM만 산 회사의 출하 방법: **사장님 결정 대기(Q2)**.

### R6. 화면·서버 판정 일치 (§0 수정)
- §0 전제("화면=entitlement")는 반만 맞다. 사이드바는 이미 W4 표로 판정한다(`SidebarMenuList.tsx:61` → `me/flags` → `readFeatureFlags.ts:10`).
- 페이지 가드 `SubscriptionGuard.tsx:22-28`도 `me/flags`의 W4 값(+access_mode)으로 판정하게 바꾼다. `me/flags`가 access_mode를 함께 돌려준다.
- 403 MODULE_DISABLED 응답은 공통 fetch 처리에서 W3 안내로 보낸다. MODULE_READ_ONLY는 W5 배너를 띄운다.
- 만료 cron: `src/app/api/v2/cron/subscription-renewal` 실행 안에서 `ends_on`이 지났는데 갱신되지 않은 구독의 회사에 `set_company_modules_access(READ_ONLY)`를 부른다. 수동 결제 회사가 기간이 끝나도 서버가 열려 있는 매출 구멍을 막는다.
- SUSPENDED·READ_ONLY에서도 결제 화면(`/[lang]/settings/billing`, B 늘 켜짐)은 가드 없이 열린다. 재결제 흐름은 FLOW B7이다.

### R7. 사장님 결정 (11-12 오후, "추천대로")
- **Q1 중간 추가 구매 = 남은 기간 일할 계산.**
  - 추가 모듈 금액 × 남은 일수 ÷ 그 기간 전체 일수, 원 단위 미만 버림. 결제 즉시 개통한다.
  - 구독 ends_on은 그대로 두고, 다음 갱신부터 보유 전체 금액으로 청구한다(R1의 modules=보유 전체).
  - 일할 견적은 `src/server/billing/modules/moduleQuote.ts`에 함수를 추가한다. applyPaid는 일할 결제일 때 subscription의 plan·starts_on·ends_on을 덮어쓰지 않는다(`effects.ts:38-45` 분기).
- **Q2 SCM 단독 출하 = 수주 없는 직접 출하 등록을 추가한다.**
  - SCM만 있어도 품목·수량·거래처·창고를 직접 넣어 출하를 만들고, 확정하면 재고가 차감된다.
  - 영업도 보유하면 기존 수주 기반 출하(L1)가 함께 열린다.
  - 직접 출하는 수주 상태 갱신이 없다. 매출 전표(L2)는 출하 금액(직접 입력 단가)으로 만든다.
