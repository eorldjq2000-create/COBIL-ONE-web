---
intent: "PGR65A-MODPAY: 결제가 PAID 되는 같은 트랜잭션에서 산 모듈을 즉시 개통(W4 행 + entitlement)하고, 중간 추가 구매는 남은 기간 일할 계산, 자동결제 정지 시 읽기 전용으로 바꾼다(지금은 사도 아무것도 열리지 않는다)"
risk: high
design: "docs/design/module-activation/PRD.md, SPEC.md(하단 '검수 반영 R1~R7' 이 앞 절보다 우선), FLOW.md, WIREFRAME.md — 이번 범위 SPEC F1 + R1 + R3 + R7(Q1) + F6 일부. F2/R2·F3·F4·F5 는 다음 계약(B)"
owns:
  - db/migrations/0060_module_purchase.sql
  - src/server/billing/schemas.ts
  - src/server/billing/types.ts
  - src/server/billing/quote.ts
  - src/server/billing/modules/moduleQuote.ts
  - src/server/billing/payments/effects.ts
  - src/server/billing/autopay/renewal.ts
  - src/server/billing/bootstrap.ts
  - scripts/db/migrate.mjs
  - vitest.pg.config.mts
  - tests/pg/wl4_modules.test.ts
  - tests/pg/pgr65a_module_purchase.test.ts
  - tests/pg/pgr65a_module_access.test.ts
  - tests/pg/pgr65a_module_guard.test.ts
  - tests/pg/w4_bs1_payment.test.ts
  - tests/pg/w4_bs1_webhook.test.ts
  - tests/pg/w4_bs2_autopay_renewal.test.ts
  - tests/pg/w4_bs2_reconcile.test.ts
  - tests/pg/w4_bs2_refund.test.ts
  - tests/pg/w4_bs2_refund_fix.test.ts
  - tests/pg/w4_bs2_refund_reconcile.test.ts
  - tests/pg/w4_b_quote.test.ts
  - tests/pg/w4_b_http.test.ts
  - tests/pg/pgr64_module_quote.test.ts
  - tests/pg/pgr67_billing_notify.test.ts
  - tests/pg/wl4_modules_routes.test.ts
  - tests/pg/sec_hardening.test.ts
  - tests/pg/db.test.ts
  - tests/pg/migrate_checksum_eol.test.ts
  - REPORT_PGR65A-MODPAY.md
owns_source: "클로드 조사(레인 HEAD bdba072f): applyPaid 호출부는 src/server/billing/payments/confirm.ts:116 하나(grep -rn applyPaid src apps tests). confirmPayment 호출부는 src/app/api/v2/billing/payments/verify/route.ts:11, src/app/api/v2/billing/payments/webhook/route.ts:59, src/server/billing/autopay/renewal.ts:115, src/server/billing/payments/reconcile.ts:57. calculateQuote 호출부는 src/server/billing/payments/prepare.ts:25, src/app/api/v2/billing/quote/route.ts:10, src/server/billing/autopay/renewal.ts:72 + 시험 9개. quoteInputSchema 사용처 src/server/billing/quote.ts:11, src/server/billing/payments/schemas.ts:4(preparePaymentSchema = quoteInputSchema), src/app/api/v2/billing/quote/route.ts:7. calculateModuleQuote 호출부 src/app/api/v2/billing/module-quote/route.ts:9. bootstrapCompanyBilling 호출부 없음(grep 결과 정의뿐). company_feature_module 을 쓰는 곳: db/migrations/0037_feature_modules.sql, src/server/modules/readModules.ts, tests/pg/wl4_modules.test.ts, tests/pg/wl4_modules_routes.test.ts — apps/admin 에는 없음(양쪽 정렬 영향 없음). 기존 수정 10개 + 새 파일 5개. owns 의 기존 시험 파일은 tests/pg/wl4_modules.test.ts 한 곳(§5)만 고치고 나머지는 회귀 확인용(수정 금지)."
tests_checked: "migrate.mjs 는 tests/pg 의 시험 57개가 직접, fixture 28개가 간접으로 import 한다(PG 시험 355개 전부가 migrate() 를 탄다). §4 의 추가는 환경변수가 '1' 이고 app.company_feature_module 이 있을 때만 도는 끝부분 블록이라 대표 파일(db.test.ts, migrate_checksum_eol.test.ts=임시 마이그레이션 폴더로 app 스키마 없이 migrate 를 부름, sec_hardening.test.ts=모든 SECURITY DEFINER 함수의 PUBLIC 실행 차단·search_path 고정 검사)을 verify 에 넣었다. 전체 355개 PG 실행은 클로드가 검수 때 원격 검증으로 돈다. 결제 시험 w4_bs1_*, w4_bs2_*, w4_b_quote, w4_b_http, pgr64_module_quote, pgr67_billing_notify 와 모듈 시험 wl4_modules_routes 는 수정 금지, verify 포함."
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/pgr65a_module_purchase.test.ts tests/pg/pgr65a_module_access.test.ts tests/pg/pgr65a_module_guard.test.ts tests/pg/w4_bs1_payment.test.ts tests/pg/w4_bs1_webhook.test.ts tests/pg/w4_bs2_autopay_renewal.test.ts tests/pg/w4_bs2_reconcile.test.ts tests/pg/w4_bs2_refund.test.ts tests/pg/w4_bs2_refund_fix.test.ts tests/pg/w4_bs2_refund_reconcile.test.ts tests/pg/w4_b_quote.test.ts tests/pg/w4_b_http.test.ts tests/pg/pgr64_module_quote.test.ts tests/pg/pgr67_billing_notify.test.ts tests/pg/wl4_modules.test.ts tests/pg/wl4_modules_routes.test.ts tests/pg/sec_hardening.test.ts tests/pg/db.test.ts tests/pg/migrate_checksum_eol.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/kst-guard.mjs && node scripts/harness/test-collection-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR65A-MODPAY 모듈 결제 즉시 개통·일할 계산·읽기 전용 전환

## 확정 사실 (클로드 조사 끝 — 다시 조사하지 마라)
- 최신 마이그레이션은 `db/migrations/0059_billing_notification_trigger.sql` → 새 번호 **0060**.
- W4 표 `app.company_feature_module`(`db/migrations/0037_feature_modules.sql:4-11`): PK(company_id, module_id), enabled 기본 true. cobil_app 은 SELECT 만(:17-18), 쓰기는 SECURITY DEFINER 함수로만(:25-59 `set_company_feature_module`, 운영자 검사 :41-49). RLS force(:13-14).
- W4 id 18개(`src/server/modules/catalog.ts:4-22`): C I S P L T N Q F H A G U B D Z X AD. 늘 켜짐 = C, B, Z, X, AD(PRD 대응표).
- 판매 모듈 → W4 대응표(PRD 승인): core→I,G,D / scm→L,T / production→N / sales→S,P,U / finance→F / hr→H / approval→A / qms→Q.
- 판매 모듈 id 목록 `MODULE_IDS`(`src/lib/subscription/moduleCatalog.ts:63`) 8개. 애드온은 sellable:false.
- 연결 카탈로그(SPEC F3): L1 = sales+scm, L2 = scm+finance, L3 = approval+sales, L4 = production+sales.
- `app.entitlement`(`db/migrations/0001_init.sql:2759-2768`): subscription_id NOT NULL, valid_from NOT NULL, valid_to NULL 허용, unique(company_id, subscription_id, feature_code, valid_from). entitlement 에는 트리거가 없다. 화면 프로필 `src/server/billing/profile.ts:31-38` 은 `valid_to > CURRENT_TIMESTAMP` 로 유효를 판정하고, valid_from 오름차순으로 읽어 마지막 행이 이긴다(:55-69).
- `app.outbox_event`(`0001_init.sql:1487-1503`) UNIQUE(company_id, topic, dedupe_key). PGR67 트리거(0059)는 topic 3개만 보므로 `modules_activated` 와 무관하다.
- `app.current_company_id()`(`0001_init.sql:3402-3433`): begin_request 컨텍스트가 없으면 NULL. `app.current_actor_id()`(:3435-3442).
- 구독 `app.subscription`(`0001_init.sql:2747-2757`) status CHECK(TRIAL·ACTIVE·PAST_DUE·SUSPENDED·CANCELLED·EXPIRED). `renewal_attempts int CHECK 0..10`, `next_attempt_at`(`db/migrations/0054_autopay.sql:47-48`).
- PAID 를 만드는 함수는 `applyPaid`(`src/server/billing/payments/effects.ts:14-71`) 하나, 호출부는 `confirm.ts:116` 하나. 결제 경로 넷(verify·웹훅·재조회·자동결제)이 모두 confirmPayment 를 거친다.
- `effects.ts:10` PaymentRow.quote_snapshot 타입 `{ planVersionId; startsOn; endsOn }`. 구독 갱신 UPDATE 는 `:38-56`(rowCount 검사 :54-56), outbox payment_paid 는 `:58-70`.
- `src/server/billing/payments/prepare.ts:25` calculateQuote → `:79` `JSON.stringify(quote)` 를 quote_snapshot 에 그대로 저장. 그래서 견적 반환값에 modules 를 넣으면 prepare 는 고치지 않는다. 구독 조회 순서는 `prepare.ts:30-36`(starts_on DESC, created_at DESC, id DESC).
- `src/server/billing/schemas.ts:3-14` quoteInputSchema(.strict + refine). `src/server/billing/types.ts:20-25` QuoteInput, `:27-37` QuoteOutput.
- `src/server/billing/quote.ts:40-49` 공급가 계산(플랜 가격 3갈래), `:73-75` 세금(basisPoints), `:77-87` 반환.
- `src/server/billing/modules/moduleQuote.ts:21-87` calculateModuleQuote(client, { modules: 'core,scm' }) → { finalPrice: number, ... }. 중복 400 DUPLICATE_MODULE, 판매 아님 400 MODULE_NOT_FOR_SALE, core 없음 400 CORE_MODULE_REQUIRED. 좌석 수는 안 쓴다(좌석 규칙은 PRD 제외 항목, 별도 계약).
- 자동결제 `src/server/billing/autopay/renewal.ts`: 직전 PAID 결제 조회 `:56-65`(snap), 갱신 견적 `:72`, 가격 인상 검사 `:74-82`(totalKrw > prevPay.amount_krw 이면 outbox renewal_price_increase 후 SKIPPED), 결제 INSERT `:91-95`(quote_snapshot = `JSON.stringify(quote)` `:94`), FAILED 전이 `:119-133`(4회째 SUSPENDED), 예외 경로 `:138-140`(`summary.errors++` 만 — 상태·시도 횟수 변화 없음).
- `src/server/billing/bootstrap.ts:57-74` 플랜 features 를 돌며 maxStaff·maxLists 는 한도형, `true`·`'ACTIVE'` 는 기능 entitlement 로 넣는다.
- 시험 DB: 파일마다 `initTestDb`(`tests/pg/fixtures/pgr3_0_fixture.ts:71-85`)가 CREATE DATABASE + `migrate()`(`scripts/db/migrate.mjs:8-132`) 후 seed 로 회사를 넣는다. `tests/pg/migrate_checksum_eol.test.ts:42,52,76,90` 은 임시 마이그레이션 폴더로 migrate 를 불러 app 스키마가 없다.
- `tests/pg/wl4_modules.test.ts:66` 이 직접 migrate 를 부르고, `:141,148,158,170` 이 회사별 company_feature_module 행이 **정확히 1개**라고 단언한다(행이 처음에 없다는 전제).
- `tests/pg/sec_hardening.test.ts:50-76`: app 스키마의 모든 SECURITY DEFINER 함수는 PUBLIC 실행 차단 + search_path 고정이어야 한다.
- 시험 도구: `tests/pg/fixtures/bs1_payment_fixture.ts` QUOTE_INPUT(:6-11, 2026-12-01~2026-12-31), TEST_ENV, seedBillingForCompany(:20-47, 회사 A 전용 — plan id 고정이라 회사 B 에 쓰면 PK 충돌), grantPayment(:49-58), portoneMock, signWebhook, makeReq(:155-173). 웹훅 요청 만들기 본보기 `tests/pg/w4_bs1_webhook.test.ts:1-56`, 자동결제 셋업 본보기 `tests/pg/w4_bs2_autopay_renewal.test.ts:1-76`(setupInitialPaid :66-76), 실패 4회 본보기 `:94-123`. 회사 B 결제 셋업 본보기 `w4_bs2_autopay_renewal.test.ts:31-35`.

## §0 할 일 1번: 실패하는 시험부터
아래 시험 파일 3개(각 200줄 이하)를 먼저 쓰고, §1 전에 돌려서 M1·M3·M5·A1·A2·A3·G1·G2 가 실패하는 것을 보고서에 적는다.

### 파일 1 `tests/pg/pgr65a_module_purchase.test.ts` (새)
셋업: `tests/pg/w4_bs1_webhook.test.ts:1-56` 그대로(initTestDb('pgr65a_buy'), seedBillingForCompany(companyA), grantPayment(companyA·memberA), safeFetch 목, makeWhReq). 도우미 `pay(body)`: preparePOST(makeReq(prepare 주소, body, userAId, companyAId)) → 응답 amountKrw 로 pMock PAID 등록 → webhookPOST(Transaction.Paid) → `{ paymentId, res }`. `today` = `SELECT (now() AT TIME ZONE 'Asia/Seoul')::date::text`.

| 이름 | 입력 | 기대 |
|---|---|---|
| M1 (T1-2) | pay({ ...QUOTE_INPUT, modules: ['core','scm'] }) | 웹훅 200 `{ status: 'PAID' }`. companyA company_feature_module: L·T·I·G·D 는 enabled true, access_mode 'ON' / S·P·U·N·F·H·A·Q 는 enabled false / C·B·Z·X·AD 는 enabled true. 판매 모듈 entitlement(feature_code IN MODULE_IDS, cancelled_at NULL) 2행 = core·scm, 각 valid_to = `('2027-01-01'::timestamp AT TIME ZONE 'Asia/Seoul')`. payment.quote_snapshot.modules = ['core','scm'], amount_krw = calculateModuleQuote(core,scm).finalPrice + 그 금액의 10% 세금(=calculateQuote 의 totalKrw). outbox `modules_activated` 1행, payload.newLinks = [] |
| M2 (T1-3) | M1 과 같은 웹훅 본문을 한 번 더(새 webhook-id), 그다음 `withRequest({ user_id: userAId, companyId: companyAId })` 안에서 `SELECT app.apply_module_purchase(companyA, 구독id, ARRAY['core','scm'], '2026-12-31')` 를 한 번 더 | 웹훅 200 `{ status: 'PAID', alreadyProcessed: true }`. entitlement core 1행·scm 1행 그대로, company_feature_module L 1행, outbox modules_activated 1행 그대로. 함수 반환값 `{}`(빈 배열) |
| M3 (T1-4) | pay({ planVersionId, seats: 1, startsOn: '2027-01-01', endsOn: '2027-01-31', modules: ['core','finance'] }) | 지금 유효한(valid_from ≤ now < valid_to) 판매 모듈 entitlement 의 feature_code 집합 = ['core','finance']. scm 행의 valid_to ≤ now. W4 enabled 행을 대응표로 되돌린 집합(그 모듈의 W4 id 가 전부 enabled 인 판매 모듈) = ['core','finance']. 두 배열을 정렬해 toEqual. 이번 outbox payload.newLinks = [] |
| M4 (T1-5) | 회사 B 결제 셋업(`w4_bs2_autopay_renewal.test.ts:31-35` 처럼 tax_code·plan_version·billing_account·subscription INSERT) 후, 회사 A 컨텍스트 withRequest 안에서 `app.apply_module_purchase(companyB, 구독B, ARRAY['core','scm'], '2026-12-31')` / `app.set_company_modules_access(companyB, 'READ_ONLY')` / 회사 A 자기 컨텍스트에서 `apply_module_purchase(companyA, 구독A, ARRAY['core','bogus'], '2026-12-31')` / `set_company_modules_access(companyA, 'OFF')` | 앞 둘은 code '42501', 뒤 둘은 code '22023'. 호출 전후로 회사 B 의 company_feature_module 행(module_id, enabled, access_mode)·entitlement 수·outbox modules_activated 수가 같다. 회사 A 의 entitlement 수도 같다 |
| M5 (R7 일할) | 관리자 Client 로 `UPDATE app.subscription SET starts_on = today - 20, ends_on = today + 9, status = 'ACTIVE'`(회사 A). 본문 `{ planVersionId, seats: 1, startsOn: today, endsOn: today+9, modules: ['core','finance','scm'], prorate: true }`. 먼저 calculateQuote(client, companyA, 본문) 로 견적, 그다음 pay(본문) | `prorateAmountKrw(BigInt(30000), BigInt(10000), 10, 30)` === `BigInt(6666)`. 견적 amountKrw === `prorateAmountKrw(BigInt(fin3), BigInt(fin2), 10, 30).toString()`(fin3 = calculateModuleQuote('core,finance,scm').finalPrice, fin2 = calculateModuleQuote('core,finance').finalPrice), 견적 prorate === true, recurringTotalKrw = fin3 + fin3 의 10%. 결제 뒤 subscription 의 plan_version_id·starts_on·ends_on 이 결제 전과 같다. L·T enabled true. scm entitlement 새 행 valid_to = `((today+9) + 1)::timestamp AT TIME ZONE 'Asia/Seoul'`. 이번 outbox payload.newLinks = ['L2'] |
| M6 (일할 거부) | M5 의 구독 상태에서 calculateQuote 로 ① startsOn = today+1 ② endsOn = today+8 ③ modules ['core','scm'](finance 빠짐) ④ modules ['core','finance','scm'] 인데 prorate 만 있고 modules 없음 → `{ ..., prorate: true }` 에서 modules 키 삭제 ⑤ modules ['core','finance','scm'] 그대로(새로 추가 없음 — M5 결제 뒤) | 다섯 개 모두 `rejects.toMatchObject({ status: 400, code: 'QUOTE_UNAVAILABLE' })`. payment 행 수 그대로 |

### 파일 2 `tests/pg/pgr65a_module_access.test.ts` (새)
셋업: `tests/pg/w4_bs2_autopay_renewal.test.ts:1-76` 그대로 복사하되(initTestDb('pgr65a_acc')) setupInitialPaid 의 QUOTE_INPUT 을 `QUOTE_M = { ...QUOTE_INPUT, modules: ['core','scm'] }` 로, `calculateQuote(..., QUOTE_INPUT)` 도 QUOTE_M 으로 바꾼다. `ALWAYS = ['C','B','Z','X','AD']`.

| 이름 | 입력 | 기대 |
|---|---|---|
| A1 (T6-1) | setupInitialPaid → `w4_bs2_autopay_renewal.test.ts:94-123` 의 FAILED 목과 next_attempt_at 당기기로 renewDueSubscriptions 4회 | 1회째 뒤: status 'PAST_DUE', 회사 A company_feature_module 전 행 access_mode 'ON'. 4회째 뒤: status 'SUSPENDED', ALWAYS 밖 행은 전부 access_mode 'READ_ONLY', ALWAYS 5행은 'ON'. 그다음 prepare(QUOTE_M) → pMock PAID(응답 amountKrw) → verify 200 `{ status: 'PAID' }` → 전 행 access_mode 'ON', subscription status 'ACTIVE' |
| A2 (T6-2) | setupInitialPaid. 목: `/payments/<id>/billing-key` POST 는 payCallCount++ 후 200 `{}`, `/payments/<id>` GET 은 500. renewDueSubscriptions 1회, 바로 1회 더 | 첫 결과 errors === 1. subscription renewal_attempts 1, status 'ACTIVE'(그대로), next_attempt_at > now + 23시간. 두 번째 실행 뒤 payCallCount 가 첫 실행 뒤와 같다 |
| A3 (R1 갱신 승계) | setupInitialPaid(QUOTE_M 대신 modules ['core','sales']) → 관리자 Client 로 `UPDATE app.subscription SET starts_on = today - 29 WHERE id = subId`(ends_on 은 setupInitialPaid 가 today 로 둠) → 일할 본문 `{ planVersionId, seats: 1, startsOn: today, endsOn: today, modules: ['core','sales','scm'], prorate: true }` 로 prepare → pMock PAID → verify → renewDueSubscriptions | renewed === 1(가격 인상 SKIPPED 아님), outbox renewal_price_increase 0행. 새 갱신 결제(renewal_key 있음)의 quote_snapshot.modules = ['core','sales','scm'], quote_snapshot.prorate 는 undefined, amount_krw = 일할 결제 snapshot 의 recurringTotalKrw. 회사 A W4 L·T·S·P·U 행 enabled true |

### 파일 3 `tests/pg/pgr65a_module_guard.test.ts` (새)
셋업: initTestDb('pgr65a_grd'), 관리자 Client.

| 이름 | 입력 | 기대 |
|---|---|---|
| G1 (bootstrap) | 회사 B 에 plan_version(id 새 uuid, plan_code 'BOOT', version_no 1, price_krw 0, features `{"maxStaff":5,"core":true,"scm":"ACTIVE","finance":true}`, valid_from '2026-01-01') INSERT 후 `bootstrapCompanyBilling(client as any, { companyId: companyB, planVersionId })` | 반환 subscriptionId 의 entitlement feature_code 목록 = ['maxStaff'] 하나, limit_value 5 |
| G2 (트리거 유무) | ① 이 시험 DB 에서 `SELECT count(*)::int FROM pg_trigger WHERE tgname = 'test_grant_all_modules' AND NOT tgisinternal` ② 회사 A 의 company_feature_module 행 ③ 새 DB `cobil_pgtest_res_pgr65a_nt_<8자리hex>` 를 관리자로 CREATE 하고, `const prev = process.env.COBIL_TEST_GRANT_ALL_MODULES; delete process.env.COBIL_TEST_GRANT_ALL_MODULES;` 뒤 `migrate({ database, pgConfig: adminConfig })`, finally 에서 env 복원 + `DROP DATABASE ... WITH (FORCE)` ④ ③의 DB 에서 같은 트리거 수와 `SELECT to_regprocedure('app.test_grant_all_modules()') IS NULL AS gone` | ① 1 ② 18행, 전부 enabled true·access_mode 'ON' ④ 트리거 0, gone true |
| G3 (문자열) | 문자열 `COBIL_TEST_GRANT_ALL_MODULES` 를 다음 파일에서 찾는다: 저장소 루트와 `apps/admin` 의 `.env` 로 시작하는 파일 전부(fs.readdirSync 로 있는 것만), `.github/workflows/` 의 파일 전부, `vercel.json`, `apps/admin/vercel.json`, `package.json`, `apps/admin/package.json`, `scripts/` 아래 전부(재귀, `scripts/db/migrate.mjs` 제외), `src/` 아래 `.ts`·`.tsx` 전부(재귀) | 위 파일 어디에도 없다(찾은 파일 목록 toEqual([])). `vitest.pg.config.mts` 에는 `COBIL_TEST_GRANT_ALL_MODULES: '1'` 이 있고, `vitest.config.mts`·`vitest.ui.config.mts` 에는 없다 |

## §1 마이그레이션 `db/migrations/0060_module_purchase.sql` (새)
1. `alter table app.company_feature_module add column if not exists access_mode text not null default 'ON' check (access_mode in ('ON','READ_ONLY'));`
2. `app.apply_module_purchase(p_company_id uuid, p_subscription_id uuid, p_modules text[], p_valid_to date) returns text[] language plpgsql security definer set search_path = pg_catalog, app, pg_temp`. 순서대로:
   - 상수 `v_map jsonb := '{"core":["I","G","D"],"scm":["L","T"],"production":["N"],"sales":["S","P","U"],"finance":["F"],"hr":["H"],"approval":["A"],"qms":["Q"]}'`, `v_links jsonb := '{"L1":["sales","scm"],"L2":["scm","finance"],"L3":["approval","sales"],"L4":["production","sales"]}'`.
   - 인자 하나라도 NULL 이면 `raise exception using errcode = '22023', message = 'INVALID_MODULE_INPUT'`.
   - `if p_company_id is distinct from app.current_company_id() then raise exception using errcode = '42501', message = 'COMPANY_MISMATCH'`.
   - `v_modules := (select array_agg(distinct m order by m) from unnest(p_modules) m)`. v_modules 가 NULL 이거나, `v_map ? m` 이 아닌 값이 있거나, 'core' 가 없으면 22023 `INVALID_MODULE_ID`.
   - `app.subscription` 에 (id = p_subscription_id, company_id = p_company_id, cancelled_at IS NULL) 행이 없으면 22023 `SUBSCRIPTION_NOT_FOUND`.
   - `v_valid_to := ((p_valid_to + 1)::timestamp at time zone 'Asia/Seoul')`.
   - `v_before` = 지금 유효한 판매 모듈 entitlement 의 feature_code 배열(company_id = p_company_id, cancelled_at IS NULL, `v_map ? feature_code`, valid_from ≤ clock_timestamp(), valid_to IS NULL OR valid_to > clock_timestamp()), 없으면 `'{}'`. **아래 INSERT·UPDATE 보다 먼저** 계산한다.
   - W4 행: `insert into app.company_feature_module (company_id, module_id, enabled, access_mode, updated_at) select p_company_id, w4.id, (m.key = any(v_modules)), 'ON', clock_timestamp() from jsonb_each(v_map) m(key, value) cross join lateral jsonb_array_elements_text(m.value) w4(id) on conflict (company_id, module_id) do update set enabled = excluded.enabled, access_mode = 'ON', updated_at = clock_timestamp();` (늘 켜짐 C·B·Z·X·AD 는 대응표에 없으므로 건드리지 않는다.)
   - entitlement 새 행: `insert into app.entitlement (company_id, created_by, subscription_id, feature_code, valid_from, valid_to) select p_company_id, app.current_actor_id(), p_subscription_id, m, clock_timestamp(), v_valid_to from unnest(v_modules) m where not exists (select 1 from app.entitlement e where e.company_id = p_company_id and e.subscription_id = p_subscription_id and e.feature_code = m and e.valid_to = v_valid_to and e.cancelled_at is null);`
   - 빠진 판매 모듈 entitlement 끝내기: `update app.entitlement e set valid_to = clock_timestamp(), updated_at = clock_timestamp(), updated_by = app.current_actor_id() where e.company_id = p_company_id and e.cancelled_at is null and (v_map ? e.feature_code) and not (e.feature_code = any(v_modules)) and (e.valid_to is null or e.valid_to > clock_timestamp());`
   - `v_new_links` = v_links 중 requires 가 전부 v_modules 안에 있고, requires 가 전부 v_before 안에 있지는 않은 키의 배열(key 오름차순), 없으면 `'{}'`.
   - outbox: `insert into app.outbox_event (company_id, created_by, topic, aggregate_type, aggregate_id, dedupe_key, payload) values (p_company_id, app.current_actor_id(), 'modules_activated', 'subscription', p_subscription_id, 'modules_activated:' || p_subscription_id || ':' || p_valid_to || ':' || array_to_string(v_modules, ','), jsonb_build_object('modules', to_jsonb(v_modules), 'newLinks', to_jsonb(v_new_links), 'subscriptionId', p_subscription_id, 'validTo', p_valid_to, 'actorId', app.current_actor_id())) on conflict (company_id, topic, dedupe_key) do nothing;`
   - `return v_new_links;`
3. `app.set_company_modules_access(p_company_id uuid, p_mode text) returns integer language plpgsql security definer set search_path = pg_catalog, app, pg_temp`: p_company_id·p_mode 가 NULL 이거나 p_mode 가 'ON'·'READ_ONLY' 가 아니면 22023 `INVALID_ACCESS_MODE`. 회사 불일치는 위와 같은 42501 `COMPANY_MISMATCH`. `update app.company_feature_module set access_mode = p_mode, updated_at = clock_timestamp() where company_id = p_company_id and module_id not in ('C','B','Z','X','AD') and access_mode <> p_mode;` → `get diagnostics v_count = row_count; return v_count;`
4. 두 함수 모두 `revoke all on function ... from public;` + `grant execute on function ... to cobil_app;`(시그니처까지 정확히: `app.apply_module_purchase(uuid, uuid, text[], date)`, `app.set_company_modules_access(uuid, text)`).
5. 두 함수 안에 `EXCEPTION WHEN OTHERS` 를 쓰지 마라 — 실패하면 applyPaid 트랜잭션 전체가 롤백되어 결제가 PAID 가 되지 않아야 한다(웹훅·재조회가 다시 시도).

## §2 견적 (R1·R7)
1. `src/server/billing/schemas.ts:3-14` quoteInputSchema 객체에 두 칸 추가: `modules: z.array(z.enum(MODULE_IDS as unknown as [string, ...string[]])).min(1).max(8).optional()`, `prorate: z.boolean().optional()`. MODULE_IDS 는 `@/lib/subscription/moduleCatalog` 에서 import. `.strict()` 와 기존 refine 은 그대로. `moduleQuoteInputSchema`(:29-33)·다른 스키마는 그대로.
2. `src/server/billing/types.ts:20-25` QuoteInput 에 `modules?: string[]; prorate?: boolean;`, `:27-37` QuoteOutput 에 `modules?: string[]; prorate?: true; recurringTotalKrw?: string;`.
3. `src/server/billing/modules/moduleQuote.ts` 끝에 두 함수 추가(기존 calculateModuleQuote 는 바꾸지 마라):
   - `export function prorateAmountKrw(fullNewKrw: bigint, fullPrevKrw: bigint, remainingDays: number, totalDays: number): bigint` — totalDays 가 1 미만이거나 remainingDays 가 1 미만이거나 totalDays 보다 크면 `HttpError(400, 'QUOTE_UNAVAILABLE', '일할 계산 기간이 올바르지 않습니다')`. delta = fullNew > fullPrev ? fullNew − fullPrev : BigInt(0). 반환 `(delta * BigInt(remainingDays)) / BigInt(totalDays)`(bigint 나눗셈 = 원 단위 미만 버림).
   - `export async function loadProrationBasis(client: PoolClient, companyId: string, startsOn: string, endsOn: string, modules: string[]): Promise<{ prevModules: string[]; remainingDays: number; totalDays: number }>`:
     - `SELECT s.id, s.status, s.starts_on::text AS starts_on, s.ends_on::text AS ends_on, (s.ends_on - s.starts_on + 1)::int AS total_days, ($3::date - $2::date + 1)::int AS remaining_days, (now() AT TIME ZONE 'Asia/Seoul')::date::text AS today FROM app.subscription s WHERE s.company_id = $1 AND s.cancelled_at IS NULL ORDER BY s.starts_on DESC, s.created_at DESC, s.id DESC LIMIT 1`($1 companyId, $2 startsOn, $3 endsOn).
     - 거부(전부 `HttpError(400, 'QUOTE_UNAVAILABLE', 문구)`): 행 없음·status ≠ 'ACTIVE'·ends_on NULL → '일할 계산할 활성 구독이 없습니다' / startsOn ≠ today → '일할 계산은 오늘부터만 가능합니다' / endsOn ≠ ends_on 또는 startsOn < starts_on → '일할 계산 기간은 현재 구독 기간 안이어야 합니다'.
     - 직전 보유: `SELECT p.quote_snapshot FROM app.payment p JOIN app.subscription_invoice i ON i.id = p.subscription_invoice_id WHERE i.subscription_id = $1 AND p.company_id = $2 AND p.status = 'PAID' ORDER BY p.paid_at DESC, p.created_at DESC LIMIT 1`. snapshot 이 문자열이면 JSON.parse. prevModules = 배열이면 snapshot.modules, 아니면 [].
     - prevModules 중 modules 에 없는 것이 있으면 400 '보유 모듈을 빼고 일할 결제할 수 없습니다'. modules 중 prevModules 에 없는 것이 하나도 없으면 400 '새로 추가하는 모듈이 없습니다'.
4. `src/server/billing/quote.ts`:
   - import 추가: `calculateModuleQuote, prorateAmountKrw, loadProrationBasis` from `./modules/moduleQuote`.
   - `:40-49` 를 다음으로 바꾼다. `let recurringAmountKrw: bigint | null = null;` 를 선언하고 `input.prorate === true && !input.modules` 이면 `HttpError(400, 'QUOTE_UNAVAILABLE', '일할 계산에는 모듈 목록이 필요합니다')`. `input.modules` 가 있으면 fullNew = `BigInt((await calculateModuleQuote(client, { modules: input.modules.join(',') })).finalPrice)`, recurringAmountKrw = fullNew. 그 안에서 `input.prorate === true` 면 basis = loadProrationBasis(client, companyId, input.startsOn, input.endsOn, input.modules), fullPrev = basis.prevModules 가 비었으면 BigInt(0), 아니면 `BigInt((await calculateModuleQuote(client, { modules: basis.prevModules.join(',') })).finalPrice)`, amountKrw = prorateAmountKrw(fullNew, fullPrev, basis.remainingDays, basis.totalDays). prorate 가 아니면 amountKrw = fullNew. `input.modules` 가 없으면 기존 3갈래(:42-49) 그대로.
   - `:73-75` 세금 계산 뒤 `recurringTotalKrw = recurringAmountKrw + (recurringAmountKrw * basisPoints) / BigInt(10000)`(recurringAmountKrw 가 null 이 아닐 때만).
   - `:77-87` 반환 객체 끝에 `...(input.modules ? { modules: [...input.modules], recurringTotalKrw: <위 값>.toString() } : {})`, `...(input.prorate === true ? { prorate: true as const } : {})`. modules 가 없는 견적의 반환 키는 지금과 똑같아야 한다(w4_b_quote 의 toEqual 이 깨지면 안 된다).
   - 파일 200줄 이하.

## §3 결제 확정·자동결제 (R1·F6)
1. `src/server/billing/payments/effects.ts`
   - `:10` quote_snapshot 타입을 `{ planVersionId: string; startsOn: string; endsOn: string; modules?: string[]; prorate?: boolean; recurringTotalKrw?: string }` 로.
   - `:38-56` 구독 갱신: `row.quote_snapshot.prorate === true` 이면 `UPDATE app.subscription SET updated_at = clock_timestamp() WHERE company_id = $1 AND id = (SELECT subscription_id FROM app.subscription_invoice WHERE id = $2 AND company_id = $1) RETURNING id`([company_id, subscription_invoice_id]) — plan_version_id·starts_on·ends_on·status 는 쓰지 않는다. 아니면 기존 UPDATE 문 끝에 `RETURNING id` 만 붙인다. 두 경우 모두 기존 rowCount 검사(:54-56) 유지. `const subscriptionId: string = subRes.rows[0].id;`
   - 그 바로 뒤(:57, outbox 앞)에 두 줄:
     - `Array.isArray(row.quote_snapshot.modules) && row.quote_snapshot.modules.length > 0` 이면 `await client.query('SELECT app.apply_module_purchase($1::uuid, $2::uuid, $3::text[], $4::date)', [row.company_id, subscriptionId, row.quote_snapshot.modules, row.quote_snapshot.endsOn])`.
     - modules 유무와 상관없이 항상 `await client.query("SELECT app.set_company_modules_access($1::uuid, 'ON')", [row.company_id])`.
   - applyFailed(:73-105)·outbox payment_paid(:58-70)는 바꾸지 마라.
2. `src/server/billing/autopay/renewal.ts`
   - `:72` 견적 인자에 `...(Array.isArray(snap.modules) && snap.modules.length > 0 ? { modules: snap.modules } : {})` 를 더한다. prorate 는 넘기지 않는다(갱신은 항상 보유 전체 금액). `:94` `JSON.stringify(quote)` 는 그대로 두면 modules·recurringTotalKrw 가 snapshot 에 들어간다.
   - `:74` 비교 기준을 `const baselineKrw = typeof snap.recurringTotalKrw === 'string' ? snap.recurringTotalKrw : prevPay.amount_krw;` 로 두고 `BigInt(quote.totalKrw) > BigInt(baselineKrw)` 로 바꾼다. `:79` payload 의 previousKrw 도 baselineKrw. (일할 결제는 금액이 작아서 그대로 비교하면 다음 갱신이 늘 '가격 인상'으로 멈춘다.)
   - `:120-132` UPDATE 끝에 `RETURNING status` 를 붙이고, 결과 `rows[0]?.status === 'SUSPENDED'` 이면 같은 client 로 `await client.query("SELECT app.set_company_modules_access($1::uuid, 'READ_ONLY')", [route.target_company_id])`. summary.failed++ 는 그대로.
   - `:138-140` catch: `summary.errors++` 뒤에 별도 withRequest(`{ user_id: route.actor_member_id, companyId: route.target_company_id }`)로 `UPDATE app.subscription SET renewal_attempts = LEAST(renewal_attempts + 1, 10), next_attempt_at = clock_timestamp() + CASE WHEN renewal_attempts + 1 = 1 THEN interval '1 day' WHEN renewal_attempts + 1 = 2 THEN interval '3 days' ELSE interval '7 days' END, updated_at = clock_timestamp() WHERE id = $1 AND company_id = $2 AND cancelled_at IS NULL AND status IN ('ACTIVE','PAST_DUE')`([route.subscription_id, route.target_company_id]). 상태(status)는 바꾸지 않는다. 이 기록 쿼리 자체가 실패하면 그 오류만 안쪽 try/catch 로 받고 루프는 다음 구독으로 간다(summary.errors 는 이미 셌다). 파일 200줄 이하.
3. `src/server/billing/bootstrap.ts:59` for 루프 첫 줄에 `if ((MODULE_IDS as readonly string[]).includes(code)) continue; // 판매 모듈 entitlement 는 결제 확정(app.apply_module_purchase)만 쓴다` 추가, MODULE_IDS 는 `@/lib/subscription/moduleCatalog` 에서 import. maxStaff·maxLists 한도 분기와 그 밖의 코드는 그대로.

## §4 시험 DB 전 모듈 부여 (R3)
1. `scripts/db/migrate.mjs`: 마이그레이션 for 루프(:77-112)가 끝난 뒤, `return { appliedCount ... }`(:114) 앞에 블록 추가:
   - `if (process.env.COBIL_TEST_GRANT_ALL_MODULES === '1')` 이고 `SELECT to_regclass('app.company_feature_module') IS NOT NULL AND to_regclass('app.company') IS NOT NULL AS ok` 가 true 일 때만 아래 SQL 한 번 실행(트랜잭션 밖, 자동 커밋):
   - `create or replace function app.test_grant_all_modules() returns trigger language plpgsql security definer set search_path = pg_catalog, app, pg_temp as $$ begin insert into app.company_feature_module (company_id, module_id, enabled) select new.id, m from unnest(array['C','I','S','P','L','T','N','Q','F','H','A','G','U','B','D','Z','X','AD']) m on conflict (company_id, module_id) do nothing; return new; end $$;` → `revoke all on function app.test_grant_all_modules() from public;` → `drop trigger if exists test_grant_all_modules on app.company;` → `create trigger test_grant_all_modules after insert on app.company for each row execute function app.test_grant_all_modules();`
   - (insert 의 select 는 `select new.id, m, true from unnest(...) m` 로 enabled 칸까지 3칸을 맞춘다. access_mode 는 기본값 'ON'.)
   - 이 함수·트리거를 마이그레이션 파일에 넣지 마라. migrate.mjs 의 나머지 줄은 바꾸지 마라.
2. `vitest.pg.config.mts:14-17` test.env 에 `COBIL_TEST_GRANT_ALL_MODULES: '1',` 한 줄 추가. 다른 vitest 설정 파일에는 넣지 마라.

## §5 기존 시험 한 곳 (행이 처음에 없다는 전제를 지키는 셋업만)
`tests/pg/wl4_modules.test.ts:66` `await migrate(...)` 바로 앞에 `const prevGrantAll = process.env.COBIL_TEST_GRANT_ALL_MODULES; delete process.env.COBIL_TEST_GRANT_ALL_MODULES;`(변수는 describe 안 let 으로 선언), afterAll(:78) 첫 줄에 `if (prevGrantAll !== undefined) process.env.COBIL_TEST_GRANT_ALL_MODULES = prevGrantAll;`. 이 두 곳 말고는 이 파일의 어떤 줄도 바꾸지 마라(단언 :117-129, :141, :148, :158, :170 포함 전부 그대로).

## §6 끝내기
verify 를 포그라운드로 끝까지 돌려 exit 0 을 확인한다(PG 가 ECONNREFUSED 5432 면 멈추고 보고 — 코드를 바꿔 우회하지 마라). 실패하는 기존 시험이 owns 의 회귀 확인용 파일이면 그 시험을 고치지 말고 멈추고, 시험 이름·오류 원문을 보고서에 적는다. `REPORT_PGR65A-MODPAY.md`: 바뀐 파일과 줄 수, §0 구현 전 실패 이름, verify 단계별 결과(파일별 통과 수), 남은 막음 표(없으면 '없음'). 그다음 owns 파일과 PLAN.md 만 `git add` 하고 레인 브랜치 rebuild/pgr65a-mod 에 커밋 1개: `git commit -m "feat(billing): PGR65A 모듈 결제 즉시 개통·일할 계산·읽기 전용 전환"`. push 금지.

## 설계 대비 정정 (SPEC 의 파일:줄을 실제 코드로 맞춘 것 — 아래 정정과 다르게 구현 금지)
- applyPaid 범위: SPEC `effects.ts:14-56` → 실제 `src/server/billing/payments/effects.ts:14-71`(outbox 까지). 구독 갱신 분기 SPEC `:38-45` → 실제 `:38-56`.
- quoteInputSchema: SPEC `schemas.ts:4` → 실제 `src/server/billing/schemas.ts:3`. (`payments/schemas.ts:4` 는 preparePaymentSchema 별칭.)
- 갱신 snapshot: SPEC `renewal.ts:92` → 실제 결제 INSERT `src/server/billing/autopay/renewal.ts:91-95`, snapshot 값은 `:94`. 수정은 `:72` 만으로 충분하다.
- 웹훅 호출: R1 `webhook/route.ts:57-60` → 실제 withRequest `:58`, confirmPayment `:59`. 재조회 `reconcile.ts:55-58` → 실제 `:57`.
- bootstrap: SPEC `bootstrap.ts:56-73` → 실제 `src/server/billing/bootstrap.ts:57-74`(루프 `:59`). R1 '한도형만' 은 판매 모듈 8개 코드만 건너뛰는 것으로 확정(애드온·기타 기능 코드는 지금 동작 유지 — 기능 삭제 금지 규칙).
- entitlement 멱등: SPEC 'ON CONFLICT DO NOTHING' 은 unique 키에 valid_from(=호출 시각)이 들어 있어(`0001_init.sql:2767`) 걸리지 않는다 → (company, subscription, feature_code, valid_to) NOT EXISTS 로 막는다(§1-2).
- valid_to: date 를 그대로 timestamptz 로 넣으면 마지막 날이 빠진다 → 종료일 다음날 0시 KST(`profile.ts:66` 의 `T23:59:59.999+09:00` 와 같은 뜻).
- '이전 보유' 판정은 W4 행이 아니라 유효 entitlement 로 한다: 시험 DB 는 R3 트리거로 W4 18행이 처음부터 켜져 있어 W4 기준이면 newLinks 가 늘 비고, 운영자 끄기(`0037_feature_modules.sql:26-56`)는 구매 이력이 아니다.
- R7 '추가 모듈 금액' = 보유 전체 견적 finalPrice − 직전 보유 견적 finalPrice(묶음 할인 반영, 0 미만이면 0). 일할 결제 snapshot 에 recurringTotalKrw 를 남겨 `renewal.ts:74` 가격 인상 검사의 기준으로 쓴다(SPEC 에 없던 보완 — 빼면 일할 결제 다음 달 자동결제가 멈춘다).
- 일할 결제 중 보유 모듈 빼기는 거부한다(빼면 기간 중 무환불 다운그레이드가 된다).
- R3 트리거를 켜면 `tests/pg/wl4_modules.test.ts:141,148,158,170` 의 '행 1개' 단언이 깨진다 → 그 파일만 셋업에서 변수를 끈다(§5). 단언 변경은 금지.
- SPEC F1 의 '웹훅만 호출'은 R1 대로 폐기(결제 경로 넷 모두 applyPaid 를 탄다).

## 금지
- `db/migrations/0037_feature_modules.sql:26-59` `set_company_feature_module` 수정·완화 금지(`tests/pg/wl4_modules.test.ts:117-129` 그대로 통과해야 한다). 이미 적용된 옛 마이그레이션(0001~0059) 수정 금지.
- 기존 시험의 단언 삭제·완화·skip·기대값 변경 금지. owns 의 기존 시험 파일은 `tests/pg/wl4_modules.test.ts` §5 두 곳 말고 수정 금지.
- 기능 삭제·항상 503/throw 로 바꾸기 금지. `src/server/billing/quote.ts:42-49` 플랜 가격 3갈래, `src/server/billing/payments/effects.ts:73-105` applyFailed 삭제·변경 금지.
- `process.env.VITEST`·`NODE_ENV`·`COBIL_TEST_GRANT_ALL_MODULES` 같은 시험용 런타임 분기를 `src/` 에 넣기 금지 — 그 변수는 `scripts/db/migrate.mjs` 와 `vitest.pg.config.mts` 에만.
- 새 SECURITY DEFINER 함수에서 search_path 생략·PUBLIC 실행 허용·`EXCEPTION WHEN OTHERS` 금지. RLS 끄기(`SET row_security = off`, `DISABLE ROW LEVEL SECURITY`) 금지.
- 옛 Firestore 결제 라우트(`src/app/api/portone/prepare-subscription` 등) 삭제·수정 금지.
- 이번 범위 밖 파일 수정 금지(다음 계약 B 몫): `src/server/http/defineRoute.ts`, `src/server/modules/readModules.ts`, `src/server/modules/checkModule.ts`, `src/server/modules/catalog.ts`, `src/server/portal/definePortalRoute.ts`, 새 routeModuleMap·moduleLinks·hasModules, `src/server/logistics/w4/shipment.ts`, `src/server/engines/approval/completion.ts`, `src/server/purchasing/shortage.ts`, cron module-backfill, `src/app/[lang]/settings/billing/**`, `src/components/SubscriptionGuard.tsx`, `src/app/api/v2/me/flags/**`, `apps/admin/**`.
- `src/server/billing/payments/prepare.ts`, `src/server/billing/payments/confirm.ts`, `src/server/billing/profile.ts` 수정 금지(견적 반환값만으로 snapshot 에 들어간다).
- owns 밖 커밋 금지, push 금지, 백그라운드 실행 금지, BOM 금지.
