---
intent: "PGR70-TOKBUY: v2 AI 토큰 구매 서버 — 서버 견적(1개 1.5원 부가세 포함, 5,000개 이상 10%·10,000개 이상 15%), 토큰 결제 준비, 결제 확정과 같은 트랜잭션의 묶음(1년 유효) 적립, 만료 임박 묶음부터 차감, 만료 안내·소멸 cron, 운영자 미사용 전량 환불(지금은 토큰을 쓰는 길만 있고 사는 길이 없어 매출이 0이다)"
risk: high
base: "a009f9a4"
design: "A:/lanes/_drafts/token-purchase/PRD.md, SPEC.md, FLOW.md, WIREFRAME.md — 이번 범위 SPEC F1·F2·F3·F4·F5·F6(전량 환불만)·F8. F7(잔액·묶음 조회 라우트)·F9(운영자 설정 화면)·고객 화면은 다음 계약. 본문 '설계 대비 정정'이 SPEC 보다 우선"
owns:
  - src/server/resources/domains/subscription_ai_portal_pay.ts
  - db/migrations/0062_token_purchase.sql
  - src/server/billing/tokens/tokenQuote.ts
  - src/server/billing/tokens/prepareTokenPurchase.ts
  - src/server/billing/tokens/applyTokenPaid.ts
  - src/app/api/v2/billing/tokens/quote/route.ts
  - src/app/api/v2/billing/tokens/prepare/route.ts
  - src/app/api/v2/cron/token-lot-expiry/route.ts
  - src/server/billing/payments/confirm.ts
  - src/server/billing/payments/effects.ts
  - src/server/ai/w4/tokens.ts
  - src/server/billing/rights.ts
  - src/server/auth/readCompanyProfile.ts
  - apps/admin/src/server/refunds.ts
  - tests/pg/fixtures/pgr70_token_fixture.ts
  - tests/pg/pgr70_token_quote.test.ts
  - tests/pg/pgr70_token_paid.test.ts
  - tests/pg/pgr70_token_debit.test.ts
  - tests/pg/pgr70_token_expiry.test.ts
  - tests/pg/pgr70_token_refund.test.ts
  - tests/pg/w4_bs1_payment.test.ts
  - tests/pg/w4_bs1_webhook.test.ts
  - tests/pg/w4_bs2_reconcile.test.ts
  - tests/pg/w4_bs2_autopay_renewal.test.ts
  - tests/pg/w4_bs2_refund.test.ts
  - tests/pg/w4_bs2_refund_fix.test.ts
  - tests/pg/w4_bs2_refund_reconcile.test.ts
  - tests/pg/pgr65a_module_purchase.test.ts
  - tests/pg/pgr65a_module_access.test.ts
  - tests/pg/pgr67_billing_notify.test.ts
  - tests/pg/pgr60_platform_setting.test.ts
  - tests/pg/pgr56_ai_token_debit.test.ts
  - tests/pg/pgr62_ocr_token.test.ts
  - tests/pg/pgr63_ocr_gemini.test.ts
  - tests/pg/w4_s_ocr.test.ts
  - tests/pg/w4_d_ai_boundary.test.ts
  - tests/pg/w4_b_rights.test.ts
  - tests/pg/w4_b_http.test.ts
  - tests/pg/me_profile.test.ts
  - tests/pg/pgr65b_module_gate.test.ts
  - tests/pg/pgr3_9_registry.test.ts
  - tests/pg/sec_hardening.test.ts
  - tests/pg/db.test.ts
  - src/server/modules/routeModuleMap.test.ts
  - REPORT_PGR70-TOKBUY.md
owns_source: "클로드 조사(레인 HEAD edb9559c, PGR65A·65B·65C·69 병합 후). applyPaid 호출부는 src/server/billing/payments/confirm.ts:116 하나, applyFailed 호출부는 confirm.ts:75, confirm.ts:83, confirm.ts:112. PaymentRow 조립은 confirm.ts:61-69, 원본 SELECT 는 confirm.ts:29-36. confirmPayment 호출부는 src/app/api/v2/billing/payments/verify/route.ts:11, src/app/api/v2/billing/payments/webhook/route.ts:59, src/server/billing/payments/reconcile.ts:57, src/server/billing/autopay/renewal.ts:122(구독 전용, 수정 안 함). lockAndAssertFeatureTokens 호출부는 src/server/ai/w4/tokens.ts:64(lockAndAssertTokens 경유 src/server/ai/w4/execute.ts:35), src/server/sales/businessCardOcr.ts:52. debitFeatureTokens 호출부는 tokens.ts:74(debitAiTokens 경유 execute.ts:107), businessCardOcr.ts:80. 호출부 코드는 바꾸지 않는다(함수 시그니처 그대로). fetchBillingRights 호출부는 src/app/api/v2/billing/rights/route.ts:8, tests/pg/w4_b_rights.test.ts:56, :75, :114, :120, :139, :166. readCompanyProfile 호출부는 src/server/auth/meProfile.ts:22, src/server/auth/resolveShellProfile.ts:25. operator_refund_begin 호출부는 apps/admin/src/server/refunds.ts:37, tests/pg/w4_bs2_refund_fix.test.ts:107, tests/pg/w4_bs2_refund_reconcile.test.ts:68, tests/pg/w4_bs2_refund.test.ts:192. operator_refund_finish 호출부는 refunds.ts:81, refunds.ts:91, apps/admin/src/server/refundReconcile.ts:95, tests/pg/w4_bs2_refund.test.ts:193. operator_set_platform_setting 호출부는 apps/admin/src/server/platformSettings.ts:50 과 tests/pg/pgr60_platform_setting.test.ts. notify_billing_event 는 트리거 outbox_billing_notify(db/migrations/0059_billing_notification_trigger.sql:64-69)만 부른다. app.payment 를 subscription_invoice JOIN 으로 읽어 인보이스 없는 토큰 결제가 저절로 빠지는 곳: src/server/billing/autopay/renewal.ts:56-61, src/server/billing/modules/moduleQuote.ts:130-135, src/server/billing/profile.ts:16-20, src/server/auth/profileSubscription.ts:8-12 — 수정하지 않는다. 기존 수정 6개, 새 파일 14개(소스 7, 시험 도구 1, 시험 5, 보고서 1)."
tests_checked: "새 시험 5개 + 회귀 23개(PG) + 단위 1개. 결제 확정(w4_bs1_*, w4_bs2_reconcile, w4_bs2_autopay_renewal, pgr65a_*), 환불(w4_bs2_refund, w4_bs2_refund_fix, w4_bs2_refund_reconcile), 알림 트리거(pgr67_billing_notify — B5 가 payment_paid·refund_stuck 무알림을 단언하므로 token_purchased 도 WHEN 목록에 넣지 않는다), 운영자 설정(pgr60_platform_setting — P4 가 billing.x 거부를 단언), 차감·잔액(pgr56, pgr62, pgr63, w4_s_ocr, w4_d_ai_boundary, w4_b_rights, w4_b_http, me_profile, pgr65b_module_gate), 표 열 추가(pgr3_9_registry ⓒ), SECURITY DEFINER·기본 실행권한(sec_hardening:51-76, :91-104), migrate(db.test). 새 v2 라우트 3개가 모듈 지도에 해석되는지 src/server/modules/routeModuleMap.test.ts(접두어 billing=B src/server/modules/routeModuleMap.ts:8, cron=X :10). 회귀 파일은 전부 수정 금지. 전체 PG 실행은 클로드가 검수 때 원격 검증으로 돈다."
verify: npx tsc --noEmit -p . && npm run typecheck:strict && npx vitest run -c vitest.pg.config.mts tests/pg/pgr70_token_quote.test.ts tests/pg/pgr70_token_paid.test.ts tests/pg/pgr70_token_debit.test.ts tests/pg/pgr70_token_expiry.test.ts tests/pg/pgr70_token_refund.test.ts tests/pg/w4_bs1_payment.test.ts tests/pg/w4_bs1_webhook.test.ts tests/pg/w4_bs2_reconcile.test.ts tests/pg/w4_bs2_autopay_renewal.test.ts tests/pg/w4_bs2_refund.test.ts tests/pg/w4_bs2_refund_fix.test.ts tests/pg/w4_bs2_refund_reconcile.test.ts tests/pg/pgr65a_module_purchase.test.ts tests/pg/pgr65a_module_access.test.ts tests/pg/pgr67_billing_notify.test.ts tests/pg/pgr60_platform_setting.test.ts tests/pg/pgr56_ai_token_debit.test.ts tests/pg/pgr62_ocr_token.test.ts tests/pg/pgr63_ocr_gemini.test.ts tests/pg/w4_s_ocr.test.ts tests/pg/w4_d_ai_boundary.test.ts tests/pg/w4_b_rights.test.ts tests/pg/w4_b_http.test.ts tests/pg/me_profile.test.ts tests/pg/pgr65b_module_gate.test.ts tests/pg/pgr3_9_registry.test.ts tests/pg/sec_hardening.test.ts tests/pg/db.test.ts && npx vitest run src/server/modules/routeModuleMap.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/kst-guard.mjs && node scripts/harness/error-leak-guard.mjs && node scripts/harness/test-collection-guard.mjs && npm run lint
attempt: 2
prior_failure:
  - 0062 에서 app.refund 에 token_qty 열을 더하고 refund 자원 hiddenColumns 에 넣지 않아 tests/pg/pgr3_9_registry.test.ts:332(ⓗ 민감 패턴 token 전수 검사) 1건 실패
open:
  - "사장님 미확정 1(기본값으로 구현): 구간 역전(4,600~4,900개가 5,000개보다, 9,500~9,900개가 10,000개보다 비쌈)은 계산식 그대로 두고 견적에 cheaperQuantity(같거나 더 싼 다음 구간 수량, 없으면 null)를 돌려준다. 화면 안내 한 줄은 다음 계약"
  - "사장님 미확정 2(기본값으로 구현): 구독 없는 회사도 토큰 구매 허용(토큰은 독립 상품, prepare 가 구독을 조회하지 않음)"
  - "PRD 확인 필요 2·3(기본값으로 구현): 1회 최대 수량은 설정 billing.token_max_quantity 기본 1,000,000, 만료됨 알림은 보낸다"
  - "부분 환불(일부 사용 후 남은 수량 환불)은 이번 범위 밖: PortOne v2 부분 취소 본문 파라미터명·최소 금액은 안티·코덱스 공식 문서 조사 필요. 이번 계약은 미사용 전량 = 전액 취소(src/server/billing/portone/client.ts:83 본문 reason 만)인 경우만 환불하고 일부 사용은 409 TOKEN_PARTIAL_REFUND_UNSUPPORTED"
  - "v2 cron 스케줄 등록 위치 미확정: vercel.json 에는 레거시 /api/cron/token-lots 만 있고 v2 cron 은 하나도 등록돼 있지 않다(Cloudflare 이전 계획 포함). 새 /api/v2/cron/token-lot-expiry 하루 1회 등록은 배포 계약 몫"
  - "다음 계약(화면): GET /api/v2/billing/tokens(잔액·묶음·구매 내역), 결제 설정 AI 토큰 탭, 운영자 설정 화면 키 4개(apps/admin/src/server/platformSettings.ts:6-18), 관리자 결제 목록의 kind 표시, 결제 내역서(src/app/[lang]/settings/billing/history/components/BillingHistoryContent.tsx)의 토큰 결제 구분"
---

# PGR70-TOKBUY v2 AI 토큰 구매 서버

## 확정 사실 (클로드 조사 끝 — 다시 조사하지 마라)
- 최신 마이그레이션 `db/migrations/0061_shipment_direct.sql` → 새 번호 **0062**. 0060·0061 은 `notify_billing_event`·`operator_set_platform_setting`·`operator_refund_*` 를 재정의하지 않았다. 따라서 재정의 원본은 각각 0059·0057·0052 다.
- `app.payment`(`db/migrations/0001_init.sql:2793-2803`): `subscription_invoice_id uuid` NULL 허용, `amount_krw bigint check > 0`, status CHECK(PENDING·PAID·FAILED·PARTIALLY_REFUNDED·REFUNDED), unique(company_id, provider, provider_payment_id). 추가 칸: currency·expires_at·failure_reason·quote_snapshot(`0048_payment_portone.sql:2-6`), renewal_key(`0054_autopay.sql:51-52`). `kind` 칸은 없다.
- `app.refund`(`0001_init.sql:2805-2814`) + `0052_refund_operator.sql:2-13`(status CHECK, requested_by·completed_at·failure_reason, 진행·완료 환불 결제당 1건 유니크 인덱스 `refund_active_per_payment`).
- `app.token_ledger`(`0001_init.sql:2846-2857`): amount bigint `<> 0`, source_id uuid NOT NULL, reversal_of_id, unique(company_id, idempotency_key). 수정·삭제 금지 트리거 `:4268`. cobil_app 은 select·insert·update(`:4314-4323` 루프). `app.token_hold`(`:2859-2868`).
- 0001 의 공통 루프(`0001_init.sql:3862-3898`)는 그때 있던 표에만 RLS·감사·touch 트리거를 붙였다. 새 표는 `0054_autopay.sql:2-38` billing_key 처럼 직접 붙인다. 마이그레이션 뒤 postgres 가 만든 함수는 PUBLIC 실행이 막힌다(`tests/pg/sec_hardening.test.ts:91-104`) → SECURITY INVOKER 함수도 cobil_app 에 GRANT EXECUTE 가 필요하다.
- 잔액식은 세 곳에 복사돼 있다: `src/server/ai/w4/tokens.ts:26-31`, `src/server/billing/rights.ts:27-32`, `src/server/auth/readCompanyProfile.ts:42-44`. 회사 잠금 키는 `tokens.ts:24` `pg_advisory_xact_lock(hashtextextended('ai_token:' || $1::text, 0))`. 차감 INSERT 는 `tokens.ts:51-56`(ON CONFLICT DO NOTHING, RETURNING 없음).
- 플랫폼 설정 키는 `0055_platform_setting.sql:4` CHECK `'^(token_cost|billing)\.[a-z_]{1,60}$'` 를 통과해야 한다 — `token.` 접두어와 숫자(`5k`)는 저장 자체가 거부된다. 읽기는 `app.platform_setting_get(text)`(`0055:15-22`, cobil_app 실행 가능), 쓰기는 `operator_set_platform_setting`(최신판 `0057_platform_setting_billing_keys.sql:3-61`, 정수만 `:16-22`, 키별 범위 `:24-43`).
- 결제 확정 경로: `src/server/billing/payments/confirm.ts:24-118`. PENDING 아니면 `:43-54` 에서 alreadyProcessed 로 끝난다(재확정 차단). PortOne 금액 검증 `:96-101`, 불일치 취소 후 applyFailed `:110-114`, applyPaid `:116`.
- `src/server/billing/payments/effects.ts`: PaymentRow `:4-19`, applyPaid `:21-102`(PAID 전이 `:22-31`, 인보이스 PAID 필수 `:33-42`, 구독 갱신 `:44-79`, 모듈 개통 `:81-86`, **`set_company_modules_access('ON')` `:87`**, outbox payment_paid `:89-101`), applyFailed `:104-136`(인보이스 VOID `:117-122` 는 `WHERE id = NULL` 이면 0행이라 토큰 결제에서도 오류 없음).
- `src/server/billing/payments/prepare.ts`: 상점 ID `:20-23`, 결제 ID `:42`, payment INSERT `:63-81`, webhook_route INSERT `:84-89`. 이 파일은 고치지 않는다.
- 라우트 본보기: POST `src/app/api/v2/billing/payments/prepare/route.ts:1-13`, GET `src/app/api/v2/billing/rights/route.ts:1-10`(readOnly), cron `src/app/api/v2/cron/subscription-renewal/route.ts:1-24`. GET 입력은 쿼리 문자열 객체(`src/server/http/defineRoute.ts:56`), 스키마 실패는 400 `VALIDATION_ERROR`(`:58-61`), 오류 본문은 `{ error: { code, message } }`(`src/server/http/errors.ts:13-21`). 관리자 오류 본문은 `{ error: code, code }`.
- 환불: `apps/admin/src/server/refunds.ts` begin `:36-39` → 오류 매핑 `:50-56` → `cancelPortOnePaymentResult(paymentId, reason)` `:63-66`(`src/server/billing/portone/client.ts:72-83`, 본문 `{ reason }` = 전액 취소) → finish `:79-96`. begin 은 `0052:16-77`(결제 FOR UPDATE `:39-43`, PAID 아니면 PAYMENT_NOT_REFUNDABLE `:56-58`, 환불액 = 결제 전액 `:61-65`, 반환 `:71-75`), finish 는 `0052:80-166`(SUCCEEDED 시 payment REFUNDED `:116-118`, 인보이스 있을 때만 VOID·구독 CANCELLED `:120-134`, outbox payment_refunded `:136-142`, REJECTED `:145-152`, STUCK `:153-164`), 권한 `0052:183-187`(cobil_admin 만).
- 알림 트리거 `0059:3-69`: topic 별 IF/ELSIF 문구, 수신자 = payment create·update 권한자, action_url '/billing', WHEN 목록 `:68`.
- 시험 도구: `tests/pg/fixtures/bs1_payment_fixture.ts` TEST_ENV(:13-18), seedBillingForCompany(:20-47, 회사 A 전용), grantPayment(:49-58, 회사 무관), portoneMock(:69-135, payments Map·cancels 배열), signWebhook, makeReq(:155-173, POST 전용). 웹훅 셋업 본보기 `tests/pg/w4_bs1_webhook.test.ts:1-56`, 운영자 환불 셋업 본보기 `tests/pg/w4_bs2_refund.test.ts:1-79`(cancelHandler·makeOpReq), 거절 본보기 `:138-143`. 시드 회사는 env.seed.companyAId·memberAId·userAId, companyBId·memberBId·userBId. 시드에 token_ledger 행은 없다.

## 입력 변형별 기대 결과 (시험 이름은 §0)
| 입력 | 기대 | 시험 |
|---|---|---|
| 수량 99 | 400 TOKEN_QUANTITY_INVALID, payment 0행 | Q2, P2 |
| 수량 100 | totalKrw '150', discountRate 0, vatKrw '13', supplyKrw '137', cheaperQuantity null | Q1 |
| 수량 150 | 400 TOKEN_QUANTITY_INVALID | Q2 |
| 수량 4,900 | '7350', 0%, cheaperQuantity 5000 | Q1 |
| 수량 5,000 | '6750', 10%, cheaperQuantity null | Q1, P1 |
| 수량 10,000 | '12750', 15%, cheaperQuantity null | Q1 |
| 수량 1,000,001 | 400 TOKEN_QUANTITY_INVALID | Q2 |
| 클라이언트가 amount 를 보냄 | 400 VALIDATION_ERROR(strict), payment 0행 | P2, Q4 |
| 같은 결제 웹훅 2회 | 2회째 200 `{ status: 'PAID', alreadyProcessed: true }`, 묶음·원장 PURCHASE·outbox token_purchased 각 1행 | C2 |
| 7일 안 미사용 환불 | 200 COMPLETED, refund amount = 결제 전액, token_qty = 수량, payment REFUNDED, 묶음 REFUNDED·남은 0, 원장 REFUND −수량, 구독 그대로 | R1, R3b |
| 7일 밖 환불 | 409 TOKEN_REFUND_WINDOW_CLOSED, refund·원장·payment·묶음 변화 0, PortOne 호출 0 | R3 |
| 일부 사용 후 환불 | 409 TOKEN_PARTIAL_REFUND_UNSUPPORTED, 쓰기 0, PortOne 호출 0 | R4 |
| 전량 사용 후 환불 | 409 TOKEN_NOTHING_TO_REFUND, 쓰기 0 | R5 |

## §0 할 일 1번: 실패하는 시험부터
아래 도구 1개와 시험 5개(각 200줄 이하)를 먼저 쓰고, §1 전에 돌려 실패 목록을 보고서에 적는다. 금액·수량 단언은 문자열(bigint 는 pg 가 문자열로 돌려준다)로 비교한다.

### 도구 `tests/pg/fixtures/pgr70_token_fixture.ts` (새)
- `seedLot(client: Client, companyId: string, o: { qty: number; remaining?: number; expiresIn: string; status?: string })` → `{ paymentId, lotId }`. ① `INSERT INTO app.payment (company_id, provider, provider_payment_id, amount_krw, status, paid_at, kind) VALUES ($1, 'PORTONE', 'seed_' || gen_random_uuid(), $2, 'PAID', clock_timestamp() - interval '1 day', 'TOKEN') RETURNING id`(amount_krw = qty × 2) ② `INSERT INTO app.token_lot (company_id, payment_id, purchased_qty, remaining_qty, paid_krw, purchased_at, expires_at, status) VALUES ($1, $2, $3, $4, $5, clock_timestamp() - interval '1 day', clock_timestamp() + $6::interval, $7) RETURNING id`(remaining 기본 qty, status 기본 'ACTIVE') ③ remaining > 0 이면 `INSERT INTO app.token_ledger (company_id, event_type, amount, source_type, source_id, idempotency_key) VALUES ($1, 'PURCHASE', remaining, 'token_lot', lotId, 'token_purchase:' || paymentId)`.
- `buyTokens(o: { client, pMock, companyId, userId, qty, via: 'webhook' or 'verify', paidAmount?: number, pgStatus?: string })` → `{ providerPaymentId, paymentDbId, amountKrw, confirm }`. tokens prepare 라우트(makeReq `http://localhost/api/v2/billing/tokens/prepare`, 본문 `{ quantity: qty }`) → `pMock.payments.set(id, { id, status: pgStatus ?? 'PAID', storeId: 'store-test', amount: { total: paidAmount ?? Number(amountKrw) }, currency: 'KRW', paidAt: new Date().toISOString() })` → via 가 webhook 이면 `w4_bs1_webhook.test.ts` 의 makeWhReq 와 같은 서명 요청(`Transaction.Paid`)을 webhook 라우트로, verify 면 verify 라우트로 → confirm = 응답 JSON. paymentDbId 는 `SELECT id FROM app.payment WHERE provider_payment_id = $1`.

### 파일 1 `tests/pg/pgr70_token_quote.test.ts` (새)
셋업: `w4_bs1_webhook.test.ts:15-40` 처럼 TEST_ENV·fetch 차단·safeFetch 목, `initTestDb('pgr70_q')`, grantPayment(회사 A·memberA), grantPayment(회사 B·memberB). seedBillingForCompany 는 부르지 않는다(회사 A·B 모두 구독 없음).

| 이름 | 입력 | 기대 |
|---|---|---|
| Q1 | `calculateTokenQuote(client as any, q)` q = 100, 4400, 4500, 4900, 5000, 9500, 9900, 10000, 20000 | totalKrw 순서대로 '150','6600','6750','7350','6750','12825','13365','12750','25500'. discountRate 0,0,0,0,10,10,10,15,15. cheaperQuantity null,null,5000,5000,null,10000,10000,null,null. 100 일 때 unitPriceMilli 1500, vatKrw '13', supplyKrw '137', currency 'KRW', quantity 100 |
| Q2 | 같은 함수에 99, 150, 0, -100, 1.5, 1000001, 1000100, NaN | 여덟 개 모두 `rejects.toMatchObject({ status: 400, code: 'TOKEN_QUANTITY_INVALID' })` |
| Q3 | 관리자 Client 로 `INSERT INTO app.platform_setting (setting_key, value) VALUES ('billing.token_price_milli_krw', '2000'::jsonb) ON CONFLICT (setting_key) DO UPDATE SET value = EXCLUDED.value` → q=1000 견적. 이어서 `billing.token_discount_pct_mid` = 20 → q=5000. 이어서 단가 값을 `'"abc"'::jsonb` 로 → q=100. 끝에 두 키 DELETE | 1000 → totalKrw '2000'. 5000 → '8000'(5000×2×80%). "abc" → `rejects.toMatchObject({ status: 500, code: 'TOKEN_PRICE_CONFIG_INVALID' })`. DELETE 뒤 100 → '150' |
| Q4 | GET `http://localhost/api/v2/billing/tokens/quote?quantity=5000`(헤더 authorization `Bearer ${await createTestToken(userAId)}`, x-company-id 회사 A) / `?quantity=5000&amount=1` / `?quantity=abc` | 200 본문 toMatchObject `{ quantity: 5000, totalKrw: '6750', discountRate: 10, cheaperQuantity: null }` / 400 error.code 'VALIDATION_ERROR' / 400 'VALIDATION_ERROR' |
| P1 | 회사 A 로 prepare `{ quantity: 5000 }` | 201, 본문 toMatchObject `{ amountKrw: '6750', currency: 'KRW', orderName: 'AI 토큰 5000개', quantity: 5000, cheaperQuantity: null, storeId: 'store-test' }`, paymentId 가 'cbl_' 로 시작. DB payment 행: kind 'TOKEN', subscription_invoice_id null, amount_krw '6750', status 'PENDING', quote_snapshot.kind 'TOKEN', quote_snapshot.quantity 5000, quote_snapshot.totalKrw '6750'. subscription_invoice 행 수 0 그대로. payment_webhook_route 1행(actor_member_id = memberA) |
| P2 | prepare `{ quantity: 5000, amount: 1 }` / `{ quantity: '5000' }` / `{ quantity: 99 }` | 400 'VALIDATION_ERROR' / 400 'VALIDATION_ERROR' / 400 'TOKEN_QUANTITY_INVALID'. 세 번 모두 payment 행 수 그대로 |
| P3 | 회사 B(subscription 0행 확인) prepare `{ quantity: 100 }`(userBId) | 201, amountKrw '150'. 회사 B subscription 행 수 0 그대로 |
| P4 | `delete process.env.NEXT_PUBLIC_PORTONE_STORE_ID` 뒤 prepare `{ quantity: 100 }`, finally 에서 복원 | 503 error.code 'PORTONE_NOT_CONFIGURED', payment 행 수 그대로 |

### 파일 2 `tests/pg/pgr70_token_paid.test.ts` (새)
셋업: `w4_bs1_webhook.test.ts:15-56` 그대로(`initTestDb('pgr70_p')`, seedBillingForCompany(회사 A), grantPayment(회사 A·memberA)). `avail(c)` = `SELECT app.token_available($1)::text AS v`.

| 이름 | 입력 | 기대 |
|---|---|---|
| C1 | 구독 행(status, plan_version_id, starts_on, ends_on) 과 company_feature_module (module_id, enabled, access_mode) 를 읽어 두고 buyTokens(qty 5000, webhook) | confirm `{ status: 'PAID' }`. token_lot 1행: purchased_qty '5000', remaining_qty '5000', paid_krw '6750', status 'ACTIVE', `expires_at = purchased_at + interval '1 year'` 이 true. 원장 1행: event_type 'PURCHASE', amount '5000', source_type 'token_lot', source_id = 묶음 id, idempotency_key = 'token_purchase:' + paymentDbId. outbox token_purchased 1행(dedupe 'token_purchased:' + paymentDbId). avail = '5000'. outbox payment_paid 중 aggregate_id = paymentDbId 0행. 구독 행·모듈 행 읽어 둔 값과 toEqual. subscription_invoice 행 수 그대로 |
| C2 | C1 과 같은 웹훅 본문을 새 webhook-id 로 1회 더 → verify 라우트 `{ paymentId }` → `UPDATE app.payment_webhook_route SET created_at = clock_timestamp() - interval '20 minutes' WHERE provider_payment_id = $1` 후 `reconcilePendingPayments()` | 웹훅 200 `{ status: 'PAID', alreadyProcessed: true }`, verify 200 같은 본문, reconcile 결과 skipped ≥ 1. 묶음 1행·원장 1행·outbox token_purchased 1행·avail '5000' 그대로 |
| C3 | buyTokens(qty 100, webhook, paidAmount 999) | confirm `{ status: 'FAILED', reason: 'AMOUNT_MISMATCH' }`, pMock.cancels 에 그 id 포함. payment status 'FAILED'. 그 결제의 token_lot 0행, 원장 'token_purchase:' + id 0행. outbox payment_failed(aggregate_id = id) 1행 |
| C4 | notification_inbox 회사 A 행 수를 읽고 buyTokens(qty 100, webhook, pgStatus 'FAILED') | confirm `{ status: 'FAILED', reason: 'PORTONE_FAILED' }`. 그 결제의 token_lot 0행. title '결제에 실패했습니다' 인 회사 A 알림 수가 늘었다(>) |
| C5 | 관리자로 회사 A subscription status 'SUSPENDED', company_feature_module 의 C·B·Z·X·AD 밖 행 access_mode 'READ_ONLY' 로 바꾼 뒤 buyTokens(qty 100, webhook). 끝에 원래 값 복원 | confirm PAID, 묶음 생김. subscription status 'SUSPENDED' 그대로, READ_ONLY 행 수 그대로 |
| C6 | ① `SELECT count(*)::int FROM app.payment WHERE kind = 'TOKEN' AND subscription_invoice_id IS NOT NULL` ② 관리자로 kind 'TOKEN' 이면서 subscription_invoice_id 에 기존 인보이스 id 를 넣은 payment INSERT | ① 0 ② code '23514' |
| C7 | 구독 결제(payments/prepare QUOTE_INPUT → PAID → verify) | verify `{ status: 'PAID' }`, 그 payment kind 'SUBSCRIPTION', token_lot 행 수 그대로, avail 그대로 |

### 파일 3 `tests/pg/pgr70_token_debit.test.ts` (새)
셋업: `initTestDb('pgr70_d')`, 관리자 Client. `debit(c, cost, key)` = `debitFeatureTokens(client as any, { companyId: c, memberId: <그 회사 member>, eventType: 'AI_USAGE', sourceType: 'test', sourceId: crypto.randomUUID(), idempotencyKey: key, cost })`. 회사 A 에 seedLot LA(qty 100, expiresIn '40 days'), LB(qty 100, expiresIn '10 days').

| 이름 | 입력 | 기대 |
|---|---|---|
| D1 | `lockAndAssertFeatureTokens(client as any, A, 'ai_execute')` → debit(A, 10, 'k1') | 반환 10. LB remaining '90', LA '100'. token_available(A) '190' |
| D2 | debit(A, 95, 'k2') | LB remaining '0', status 'EXHAUSTED'. LA '95'. available '95' |
| D3 | debit(A, 95, 'k2') 한 번 더 | idempotency_key 'k2' 원장 1행. LA '95', available '95' |
| D4 | seedLot LC(qty 50, expiresIn '-1 hour') → debit(A, 10, 'k3') | seed 직후 available '95'(원장 합 145 − 만료 50). 차감 뒤 LC remaining '50' 그대로, LA '85', available '85' |
| D5 | 회사 B 에 seedLot(qty 20, expiresIn '-1 hour') → `lockAndAssertFeatureTokens(client as any, B, 'ai_execute')` | `rejects.toMatchObject({ status: 402, code: 'INSUFFICIENT_TOKENS' })`(원장 합은 20 ≥ 10 이지만 만료분이라 쓸 수 없다) |
| D6 | 회사 B 원장 `('ADJUST', 30, 'manual', 새 uuid, 'pgr70:manual')` INSERT → debit(B, 10, 'kb1') | available(B) 처음 '30', 차감 뒤 '20'. B 묶음 remaining '20'·status 'ACTIVE' 그대로 |
| D7 | `fetchBillingRights(client as any, A, memberA)` | aiTokenBalance === 85 |
| D8 | 회사 A·B 각각 `SELECT coalesce(sum(remaining_qty),0)::bigint FROM app.token_lot WHERE company_id=$1 AND status='ACTIVE' AND expires_at > clock_timestamp()` 와 token_available 비교 | 앞 값 ≤ 뒤 값(BigInt 비교) |

### 파일 4 `tests/pg/pgr70_token_expiry.test.ts` (새)
셋업: `initTestDb('pgr70_e')`, 관리자 Client, grantPayment(회사 A·memberA), `process.env.CRON_SECRET = 'pgr70-cron'`(afterAll 복원). `sweep()` = cron 라우트 POST(`x-cron-secret: pgr70-cron`) 의 응답 JSON. 시드: 회사 A N30(qty 100, '29 days'), N7(qty 100, '6 days'), LC(qty 50, '-1 hour'), 회사 B XB(qty 20, '-1 hour'). `recipients` = 회사 A 의 payment create·update 권한 member 수(DISTINCT, 1 이상 확인).

| 이름 | 입력 | 기대 |
|---|---|---|
| E1 | available(A)·available(B) 를 읽고 sweep() | 응답 toEqual `{ scanned: 4, noticed30: 1, noticed7: 1, expired: 2 }`. outbox token_lot_expiring 2행(N30 payload.daysLeft 30, N7 payload.daysLeft 7, payload.remaining 100). N7 의 notified_7_at·notified_30_at 둘 다 not null. LC status 'EXPIRED', remaining '0', 원장 'token_expiry:' + LC 1행 amount '-50'. XB 도 같은 모양(amount '-20'). outbox token_lot_expired 2행. available(A)·available(B) 읽어 둔 값 그대로. 회사 A 알림 title 'AI 토큰이 곧 만료됩니다' 수 = 2 × recipients, 'AI 토큰이 소멸했습니다' 수 = recipients |
| E2 | sweep() 한 번 더 | toEqual `{ scanned: 0, noticed30: 0, noticed7: 0, expired: 0 }`. outbox·원장·알림 행 수 그대로 |
| E3 | `UPDATE app.token_lot SET expires_at = clock_timestamp() + interval '5 days' WHERE id = N30` → sweep() | noticed7 1. N30 notified_7_at not null. outbox token_lot_expiring 3행 |
| E4 | seedLot LR(qty 60, '-1 hour', status 'REFUNDING') 직전·직후 available(A) → sweep() | seed 전후 available 같다. sweep 뒤 LR status 'REFUNDING', remaining '60', 원장 'token_expiry:' + LR 0행 |
| E5 | x-cron-secret 없이 POST / 틀린 값 | 둘 다 401, error.code 'UNAUTHORIZED', outbox 행 수 그대로 |
| E6 | `SELECT has_function_privilege('cobil_app','app.token_lot_sweep(integer)','EXECUTE') AS a, has_function_privilege('public','app.token_lot_sweep(integer)','EXECUTE') AS p` | a true, p false |

### 파일 5 `tests/pg/pgr70_token_refund.test.ts` (새)
셋업: `tests/pg/w4_bs2_refund.test.ts:1-79` 그대로(`initTestDb('pgr70_rf')`, cancelHandler·cancelCallCount·makeOpReq, seedBillingForCompany·grantPayment 회사 A). 매 시험 buyTokens(via verify). `lot(pid)` = 그 결제의 token_lot 행. `subRow` = 회사 A subscription (status, plan_version_id, starts_on, ends_on).

| 이름 | 입력 | 기대 |
|---|---|---|
| R1 | subRow·available 읽기 → buyTokens(qty 300) → cancelHandler 200 `{ cancellation: { status: 'SUCCEEDED', id: 'cx_t1' } }` → 환불 `{ paymentId: paymentDbId, reason: '미사용 환불' }` | 200 `{ status: 'COMPLETED' }`. refund 행: amount_krw '450', token_qty '300', status 'COMPLETED', provider_refund_id 'cx_t1'. payment status 'REFUNDED'. lot status 'REFUNDED', remaining '0'. 원장 'token_refund:' + refundId 1행: event_type 'REFUND', amount '-300', source_id = lot id, reversal_of_id = 'token_purchase:' + paymentDbId 원장 id. available = 읽어 둔 값(구매 +300, 환불 −300). subRow toEqual 읽어 둔 값(구독 취소 없음). subscription_invoice 행 수 그대로. outbox payment_refunded 1행(dedupe 'payment_refunded:' + refundId), 회사 A 알림 '환불이 완료되었습니다' 의 body 에 '450원' 포함. cancelCallCount 1 증가 |
| R2 | R1 결제 재환불 | 409 error 'PAYMENT_NOT_REFUNDABLE'. refund 행 수·cancelCallCount 그대로 |
| R3 | buyTokens(qty 100) → `UPDATE app.token_lot SET purchased_at = clock_timestamp() - interval '7 days 1 second' WHERE payment_id = $1` → 환불 | 409 'TOKEN_REFUND_WINDOW_CLOSED'. 그 결제 refund 0행, payment 'PAID', lot 'ACTIVE'·remaining '100', 원장 행 수 그대로, cancelCallCount 그대로, operator_audit REFUND_REQUEST 수 그대로 |
| R3b | buyTokens(qty 100) → purchased_at = `clock_timestamp() - interval '6 days 23 hours'` → 성공 cancelHandler → 환불 | 200 COMPLETED, lot 'REFUNDED' |
| R4 | buyTokens(qty 300) → `UPDATE app.token_lot SET expires_at = clock_timestamp() + interval '300 days' WHERE payment_id = $1`(먼저 차감되게) → debitFeatureTokens(client as any, { 회사 A, memberA, 'AI_USAGE', 'test', 새 uuid, 'pgr70:r4', cost 120 }) → 환불 | lot remaining '180'. 409 'TOKEN_PARTIAL_REFUND_UNSUPPORTED'. refund 0행, lot 'ACTIVE'·'180', payment 'PAID', cancelCallCount 그대로 |
| R5 | buyTokens(qty 100) → expires_at = now + '200 days' → 같은 방식 cost 100 차감 → 환불 | lot 'EXHAUSTED'. 409 'TOKEN_NOTHING_TO_REFUND', 쓰기 0 |
| R6 | buyTokens(qty 100) → cancelHandler 400 `{ type: 'PAYMENT_NOT_PAID' }` → 환불, 이어서 cancelHandler 성공으로 바꿔 같은 결제 재환불 | 첫 번째 409 'REFUND_REJECTED', refund 'FAILED', lot 'ACTIVE'·'100', 원장 REFUND 0행. 두 번째 200 COMPLETED, lot 'REFUNDED' |
| R7 | available 읽기 → buyTokens(qty 100) → cancelHandler 가 throw → 환불 → 관리자로 `SELECT app.operator_refund_finish($1,'SUCCEEDED',null,null)`(refundId) | 환불 202 `{ status: 'PG_REQUESTED' }`. 그 직후 lot 'REFUNDING', available = 읽어 둔 값(구매 +100 이 REFUNDING 이라 빠짐). finish 반환 'COMPLETED', lot 'REFUNDED'·'0', 원장 REFUND '-100', available 그대로 |

## §1 마이그레이션 `db/migrations/0062_token_purchase.sql` (새)
1. `alter table app.payment add column if not exists kind text not null default 'SUBSCRIPTION';` `alter table app.payment add constraint payment_kind_check check (kind in ('SUBSCRIPTION','TOKEN'));` `alter table app.payment add constraint payment_token_no_invoice check (kind <> 'TOKEN' or subscription_invoice_id is null);`
2. `alter table app.refund add column if not exists token_qty bigint check (token_qty is null or token_qty > 0);`
3. `create table if not exists app.token_lot` — 칸: `id uuid primary key default app.uuidv7()`, `company_id uuid not null references app.company(id)`, `created_at timestamptz not null default clock_timestamp()`, `created_by uuid`, `updated_at timestamptz not null default clock_timestamp()`, `updated_by uuid`, `row_version bigint not null default 1`, `payment_id uuid not null`, `purchased_qty bigint not null check (purchased_qty > 0)`, `remaining_qty bigint not null check (remaining_qty >= 0 and remaining_qty <= purchased_qty)`, `paid_krw bigint not null check (paid_krw > 0)`, `purchased_at timestamptz not null`, `expires_at timestamptz not null`, `status text not null default 'ACTIVE' check (status in ('ACTIVE','EXHAUSTED','EXPIRED','REFUNDING','REFUNDED'))`, `notified_30_at timestamptz`, `notified_7_at timestamptz`, `unique (company_id, payment_id)`, `check (expires_at > purchased_at)`, `foreign key (company_id, payment_id) references app.payment(company_id, id)`. branch_id·cancelled_* 칸은 만들지 않는다.
   - 인덱스: `create index if not exists token_lot_alloc_idx on app.token_lot(company_id, status, expires_at);` `create index if not exists token_lot_sweep_idx on app.token_lot(expires_at) where status = 'ACTIVE';`
   - `0054_autopay.sql:25-38` 순서 그대로: owner cobil_owner, enable·force row level security, 정책 `token_lot_scope`(using·with check `company_id = app.current_company_id()`), `revoke all on app.token_lot from cobil_app; grant select, insert, update on app.token_lot to cobil_app;`, 트리거 `touch_audit`(before update, `app.touch_audit_columns()`), `audit_mutation`(after insert or update or delete, `app.record_audit_event()`).
4. `create or replace function app.token_available(p_company_id uuid) returns bigint language sql set search_path = pg_catalog, app, pg_temp` — 본문: `select (coalesce((select sum(amount) from app.token_ledger where company_id = p_company_id and cancelled_at is null), 0) - coalesce((select sum(amount) from app.token_hold where company_id = p_company_id and status = 'HELD' and cancelled_at is null), 0) - coalesce((select sum(remaining_qty) from app.token_lot where company_id = p_company_id and (status = 'REFUNDING' or (status = 'ACTIVE' and expires_at <= clock_timestamp()))), 0))::bigint`. SECURITY DEFINER 아님. `grant execute on function app.token_available(uuid) to cobil_app, cobil_admin;`
5. `create or replace function app.token_lot_allocate(p_company_id uuid, p_cost bigint) returns bigint language plpgsql set search_path = pg_catalog, app, pg_temp`(SECURITY DEFINER 아님): 인자 NULL 이거나 p_cost ≤ 0 이면 `raise exception using errcode = '22023', message = 'INVALID_TOKEN_ALLOCATION'`. `v_left := p_cost`. `for r in select id, remaining_qty from app.token_lot where company_id = p_company_id and status = 'ACTIVE' and remaining_qty > 0 and expires_at > clock_timestamp() order by expires_at, purchased_at, id for update loop` — `exit when v_left = 0;` `v_take := least(r.remaining_qty, v_left);` `update app.token_lot set remaining_qty = remaining_qty - v_take, status = case when remaining_qty - v_take = 0 then 'EXHAUSTED' else status end, updated_at = clock_timestamp() where id = r.id;` `v_left := v_left - v_take;`. `return p_cost - v_left;`(묶음이 모자라면 나머지는 묶음 없는 잔액에서 쓴 것이다). `grant execute on function app.token_lot_allocate(uuid, bigint) to cobil_app;`
6. `create or replace function app.token_lot_sweep(p_limit integer) returns jsonb language plpgsql security definer set search_path = pg_catalog, app, pg_temp`:
   - `v_limit := least(greatest(coalesce(p_limit, 200), 1), 1000)`. 카운터 scanned·n30·n7·expired = 0.
   - 후보(잠그지 않고 읽기): `for c in select t.id, t.company_id from app.token_lot t where t.status = 'ACTIVE' and (t.expires_at <= clock_timestamp() or (t.remaining_qty > 0 and ((t.notified_7_at is null and t.expires_at <= clock_timestamp() + interval '7 days') or (t.notified_30_at is null and t.expires_at <= clock_timestamp() + interval '30 days')))) order by t.expires_at, t.id limit v_limit loop`
   - 각 후보: **먼저** `perform pg_advisory_xact_lock(hashtextextended('ai_token:' || c.company_id::text, 0));` 그다음 `select * into l from app.token_lot where id = c.id and status = 'ACTIVE' for update;` 없으면 `continue`. scanned + 1.
   - `l.expires_at <= clock_timestamp()`: remaining > 0 이면 원장 `insert into app.token_ledger (company_id, event_type, amount, source_type, source_id, idempotency_key) values (l.company_id, 'EXPIRY', -l.remaining_qty, 'token_lot', l.id, 'token_expiry:' || l.id::text) on conflict (company_id, idempotency_key) do nothing;` 와 outbox `token_lot_expired`(aggregate_type 'token_lot', aggregate_id l.id, dedupe 'token_lot_expired:' || l.id, payload `jsonb_build_object('lotId', l.id, 'expiredQty', l.remaining_qty, 'expiresAt', l.expires_at)`, `on conflict (company_id, topic, dedupe_key) do nothing`). remaining 과 상관없이 `update app.token_lot set remaining_qty = 0, status = 'EXPIRED', updated_at = clock_timestamp() where id = l.id;` expired + 1.
   - 아니고 remaining > 0, notified_7_at null, expires_at ≤ now + 7일: outbox `token_lot_expiring`(dedupe 'token_lot_expiring:' || l.id || ':7', payload `{lotId, daysLeft: 7, remaining, expiresAt}`), `update ... set notified_7_at = clock_timestamp(), notified_30_at = coalesce(notified_30_at, clock_timestamp())`. n7 + 1.
   - 아니고 remaining > 0, notified_30_at null, expires_at ≤ now + 30일: daysLeft 30, dedupe ':30', `notified_30_at = clock_timestamp()`. n30 + 1.
   - outbox INSERT 칸은 `0052:136-142` 와 같다(`id app.uuidv7()`, company_id, topic, aggregate_type, aggregate_id, dedupe_key, payload).
   - `return jsonb_build_object('scanned', .., 'noticed30', .., 'noticed7', .., 'expired', ..);`
   - `revoke all on function app.token_lot_sweep(integer) from public; grant execute on function app.token_lot_sweep(integer) to cobil_app;`
7. `app.notify_billing_event()` 재정의: `0059_billing_notification_trigger.sql:3-62` 를 글자 그대로 복사하고 `:24`(payment_refunded 분기 끝) 뒤, `ELSE` 앞에 두 분기만 넣는다 — `ELSIF NEW.topic = 'token_lot_expiring' THEN v_title := 'AI 토큰이 곧 만료됩니다'; v_body := to_char((NEW.payload->>'remaining')::numeric, 'FM999,999,999,999') || '개가 ' || (NEW.payload->>'daysLeft') || '일 안에 소멸합니다. 기한 안에 사용해 주세요.'; v_priority := 'NORMAL';` / `ELSIF NEW.topic = 'token_lot_expired' THEN v_title := 'AI 토큰이 소멸했습니다'; v_body := to_char((NEW.payload->>'expiredQty')::numeric, 'FM999,999,999,999') || '개가 유효기간 1년이 지나 소멸했습니다.'; v_priority := 'NORMAL';`. 트리거는 `0059:64-69` 모양으로 DROP 후 CREATE 하되 WHEN 을 `NEW.topic IN ('payment_failed','renewal_price_increase','payment_refunded','token_lot_expiring','token_lot_expired')` 로. token_purchased 는 넣지 않는다.
8. `app.operator_set_platform_setting` 재정의: `0057_platform_setting_billing_keys.sql:3-58` 을 글자 그대로 복사하고 `:41`(`ELSE`) 앞에 세 분기만 넣는다 — `ELSIF p_key = 'billing.token_price_milli_krw' THEN` 1~100000 밖이면 INVALID_REQUEST / `ELSIF p_key IN ('billing.token_discount_pct_mid', 'billing.token_discount_pct_high') THEN` 0~90 밖이면 INVALID_REQUEST / `ELSIF p_key = 'billing.token_max_quantity' THEN` 100~10000000 밖이면 INVALID_REQUEST. 기존 키 `token_cost.ai_execute`·`token_cost.ocr_business_card`·`billing.module_price_*` 8개 분기는 한 글자도 바꾸지 않는다. 끝에 `0057:60-61` REVOKE·GRANT 그대로.
9. `app.operator_refund_begin` 재정의: `0052_refund_operator.sql:16-77` 을 복사하고 아래만 바꾼다.
   - DECLARE 추가: `v_kind text; v_lot_id uuid; v_lot_status text; v_purchased bigint; v_remaining bigint; v_purchased_at timestamptz; v_expires_at timestamptz; v_token_qty bigint := NULL;`
   - `:39-43` SELECT 에 `kind` 를 더해 `v_kind` 로 받는다.
   - `:56-58` PAID 검사 바로 뒤: `IF v_kind = 'TOKEN' THEN` `PERFORM pg_advisory_xact_lock(hashtextextended('ai_token:' || v_company_id::text, 0));` `SELECT id, status, purchased_qty, remaining_qty, purchased_at, expires_at INTO v_lot_id, v_lot_status, v_purchased, v_remaining, v_purchased_at, v_expires_at FROM app.token_lot WHERE company_id = v_company_id AND payment_id = p_payment_id FOR UPDATE;` 검사 순서: ① NOT FOUND 이거나 v_lot_status <> 'ACTIVE' 이거나 v_remaining = 0 → `RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'TOKEN_NOTHING_TO_REFUND'` ② `clock_timestamp() > v_purchased_at + interval '7 days' OR v_expires_at <= clock_timestamp()` → 'TOKEN_REFUND_WINDOW_CLOSED' ③ `v_remaining <> v_purchased` → 'TOKEN_PARTIAL_REFUND_UNSUPPORTED'. 통과하면 `UPDATE app.token_lot SET status = 'REFUNDING', updated_at = clock_timestamp() WHERE id = v_lot_id;` `v_token_qty := v_remaining;` `END IF;`
   - `:61-65` refund INSERT 에 칸 `token_qty` 와 값 `v_token_qty` 추가. 환불액은 그대로 결제 전액(v_amount_krw).
   - 반환(`:71-75`)·감사(`:67-69`)·나머지 줄은 그대로. 끝에 `0052:183-184` REVOKE·GRANT 그대로.
10. `app.operator_refund_finish` 재정의: `0052:80-166` 을 복사하고 아래만 바꾼다.
   - DECLARE 추가: `v_kind text; v_token_qty bigint; v_lot_id uuid; v_lot_status text; v_purchase_ledger uuid;`
   - `:98-102` SELECT 에 `token_qty` 를 더해 `v_token_qty` 로 받는다. `:104-106` NOOP 검사 뒤 `SELECT kind INTO v_kind FROM app.payment WHERE id = v_payment_id;`
   - SUCCEEDED: `:116-118` payment REFUNDED 바로 뒤 `IF v_kind = 'TOKEN' THEN` advisory lock(같은 키, v_company_id) → `SELECT id, status INTO v_lot_id, v_lot_status FROM app.token_lot WHERE company_id = v_company_id AND payment_id = v_payment_id FOR UPDATE;` → `IF FOUND AND v_lot_status = 'REFUNDING' THEN` `SELECT id INTO v_purchase_ledger FROM app.token_ledger WHERE company_id = v_company_id AND idempotency_key = 'token_purchase:' || v_payment_id::text;` `INSERT INTO app.token_ledger (company_id, event_type, amount, source_type, source_id, reversal_of_id, idempotency_key) VALUES (v_company_id, 'REFUND', -v_token_qty, 'token_lot', v_lot_id, v_purchase_ledger, 'token_refund:' || p_refund_id::text) ON CONFLICT (company_id, idempotency_key) DO NOTHING;` `UPDATE app.token_lot SET remaining_qty = 0, status = 'REFUNDED', updated_at = clock_timestamp() WHERE id = v_lot_id;` `END IF; END IF;` `:120-142`(인보이스·구독·outbox)는 그대로 — 토큰 결제는 인보이스가 NULL 이라 `:123` 에 걸리지 않는다.
   - REJECTED: `:146-150` 뒤 `IF v_kind = 'TOKEN' THEN UPDATE app.token_lot SET status = 'ACTIVE', updated_at = clock_timestamp() WHERE company_id = v_company_id AND payment_id = v_payment_id AND status = 'REFUNDING'; END IF;`
   - STUCK 분기는 그대로. 끝에 `0052:186-187` REVOKE·GRANT 그대로.
11. 새 함수 어디에도 `EXCEPTION WHEN OTHERS` 를 쓰지 않는다.

## §2 견적·결제 준비
1. `src/server/billing/tokens/tokenQuote.ts` (새, 120줄 이하):
   - 상수 `TOKEN_PRICE_MILLI_DEFAULT = 1500`, `TOKEN_DISCOUNT_MID_DEFAULT = 10`, `TOKEN_DISCOUNT_HIGH_DEFAULT = 15`, `TOKEN_MAX_QUANTITY_DEFAULT = 1_000_000`, `TOKEN_TIER_MID = 5000`, `TOKEN_TIER_HIGH = 10000`, `TOKEN_UNIT = 100`.
   - `tokenQuoteQuerySchema = z.object({ quantity: z.string().regex(/^[0-9]{1,9}$/) }).strict()`, `tokenPrepareSchema = z.object({ quantity: z.number() }).strict()`.
   - 설정 읽기 함수 하나: `SELECT app.platform_setting_get($1) AS v`(`src/server/ai/w4/tokens.ts:10` 방식). v 가 null·undefined 면 기본값, 정수이고 범위 안이면 v, 그 밖이면 `HttpError(500, 'TOKEN_PRICE_CONFIG_INVALID', 'AI 토큰 가격 설정이 올바르지 않습니다')`. 키·범위: `billing.token_price_milli_krw` 1~100000, `billing.token_discount_pct_mid`·`billing.token_discount_pct_high` 0~90, `billing.token_max_quantity` 100~10000000(§1-8 과 같은 범위).
   - `export async function calculateTokenQuote(client: PoolClient, quantity: number): Promise<TokenQuote>`: 설정 4개를 읽은 뒤 `!Number.isSafeInteger(quantity) or quantity < 100 or quantity % 100 !== 0 or quantity > max` 이면 `HttpError(400, 'TOKEN_QUANTITY_INVALID', '수량은 100개 단위로 100개 이상 입력해 주세요')`. `rate(q) = q >= 10000 ? high : q >= 5000 ? mid : 0`. `total(q) = (BigInt(q) * BigInt(priceMilli) * BigInt(100 - rate(q))) / BigInt(100000)`(bigint 나눗셈 = 원 미만 버림). `vat = total / BigInt(11)`, `supply = total - vat`. `cheaperQuantity` = [5000, 10000] 중 `T > quantity && T <= max && total(T) <= total(quantity)` 인 첫 T, 없으면 null.
   - 반환 `{ quantity, unitPriceMilli, discountRate, supplyKrw, vatKrw, totalKrw, currency: 'KRW', cheaperQuantity }`(금액 3개는 `.toString()`).
2. `src/server/billing/tokens/prepareTokenPurchase.ts` (새): `prepareTokenPurchase(client, ctx: { companyId; memberId }, input: { quantity: number })`.
   - 상점 ID 검사는 `prepare.ts:20-23` 과 같다. 견적 = calculateTokenQuote. `BigInt(totalKrw) <= BigInt(0)` 이면 400 `PAYMENT_NOT_REQUIRED`(`prepare.ts:26-28` 문구 그대로). 구독 조회·인보이스 생성은 하지 않는다.
   - 결제 ID 는 `prepare.ts:42` 와 같다. payment INSERT 는 `prepare.ts:63-81` 모양에 `kind` 칸을 더하고 subscription_invoice_id 는 NULL: 값 `($1, $2, NULL, 'PORTONE', $3, $4, 'KRW', 'PENDING', clock_timestamp() + make_interval(mins => $5::int), $6::jsonb, 'TOKEN')`, $5 = PAYMENT_TTL_MINUTES(`src/server/billing/payments/schemas.ts:13`), $6 = `JSON.stringify({ kind: 'TOKEN', quantity, unitPriceMilli, discountRate, supplyKrw, vatKrw, totalKrw })`.
   - webhook_route INSERT 는 `prepare.ts:84-89` 그대로(없으면 웹훅·재조회가 못 찾는다).
   - 반환 `{ paymentId, storeId, amountKrw: totalKrw, currency: 'KRW', expiresAt, orderName: 'AI 토큰 ' + quantity + '개', quantity, cheaperQuantity }`.
3. 라우트(새):
   - `src/app/api/v2/billing/tokens/quote/route.ts`: `export const GET = defineRoute({ method: 'GET', readOnly: true, schema: tokenQuoteQuerySchema, successStatus: 200, handler: (ctx) => calculateTokenQuote(ctx.client, Number(ctx.input.quantity)) })`.
   - `src/app/api/v2/billing/tokens/prepare/route.ts`: `src/app/api/v2/billing/payments/prepare/route.ts:1-13` 과 같은 모양(method POST, action 'create', resourceType 'payment', successStatus 201), schema `tokenPrepareSchema`, handler `prepareTokenPurchase(ctx.client, { companyId: ctx.companyId, memberId: ctx.memberId }, ctx.input)`.

## §3 결제 확정 시 적립
1. `src/server/billing/payments/confirm.ts:30` SELECT 칸 목록에 `kind` 추가, `:61-69` paymentRow 에 `kind: row.kind,` 추가. 다른 줄은 바꾸지 않는다.
2. `src/server/billing/payments/effects.ts`
   - `:4-19` PaymentRow: `subscription_invoice_id: string | null;`, `kind: 'SUBSCRIPTION' | 'TOKEN';` 추가, quote_snapshot 타입에 `kind?: string; quantity?: number; totalKrw?: string;` 추가.
   - `:31`(PAID 전이 rowCount 검사 끝) 바로 뒤, `:33` 인보이스 갱신 앞에 `if (row.kind === 'TOKEN') { await applyTokenPaid(client, row, paidAt); return; }`. 그래서 토큰 결제는 인보이스·구독·모듈 개통·`set_company_modules_access('ON')`(`:87`)·payment_paid outbox(`:89-101`)를 하나도 타지 않는다(정지 회사가 토큰을 사도 정지가 풀리지 않는다).
   - applyFailed(`:104-136`)는 바꾸지 않는다.
3. `src/server/billing/tokens/applyTokenPaid.ts` (새): `export async function applyTokenPaid(client: PoolClient, row: PaymentRow, paidAt: string): Promise<void>`(PaymentRow 는 `import type`).
   - `qty = row.quote_snapshot.quantity`. `!Number.isSafeInteger(qty) or qty < 100 or String(row.quote_snapshot.totalKrw) !== row.amount_krw` 이면 `HttpError(409, 'PAYMENT_STATE_CONFLICT', '토큰 결제 내용이 올바르지 않습니다')`.
   - 회사 잠금 `tokens.ts:24` 와 같은 SQL(row.company_id).
   - `INSERT INTO app.token_lot (company_id, created_by, payment_id, purchased_qty, remaining_qty, paid_krw, purchased_at, expires_at) VALUES ($1, app.current_actor_id(), $2, $3, $3, $4, $5::timestamptz, $5::timestamptz + interval '1 year') ON CONFLICT (company_id, payment_id) DO NOTHING RETURNING id` (row.company_id, row.id, qty, row.amount_krw, paidAt). rowCount 가 1 이 아니면 return.
   - 원장 `INSERT INTO app.token_ledger (company_id, created_by, event_type, amount, source_type, source_id, idempotency_key) VALUES ($1, app.current_actor_id(), 'PURCHASE', $2, 'token_lot', $3, $4) ON CONFLICT (company_id, idempotency_key) DO NOTHING`, $4 = `'token_purchase:' + row.id`.
   - outbox `token_purchased`: aggregate_type 'payment', aggregate_id row.id, dedupe `'token_purchased:' + row.id`, payload `{ paymentId, lotId, quantity, amountKrw }`, `ON CONFLICT (company_id, topic, dedupe_key) DO NOTHING`.
   - try/catch 로 오류를 삼키지 않는다 — 실패하면 확정 트랜잭션 전체가 롤백되고 결제는 PENDING 으로 남아 재조회가 다시 시도한다.

## §4 차감·잔액
1. `src/server/ai/w4/tokens.ts:26-31` 쿼리를 `SELECT app.token_available($1::uuid) AS balance` 로 바꾼다. 잠금 `:24`·비용 `:25`·402 `:32-35` 는 그대로.
2. `tokens.ts:51-56` INSERT 끝에 `RETURNING id` 를 붙이고, 결과 rowCount 가 1 일 때만 `await client.query('SELECT app.token_lot_allocate($1::uuid, $2::bigint)', [p.companyId, p.cost])`. 함수 시그니처·반환 타입(void)은 그대로.
3. `src/server/billing/rights.ts:27-32` 쿼리를 `SELECT app.token_available($1::uuid) AS balance` 로. `:33` 은 그대로.
4. `src/server/auth/readCompanyProfile.ts:42-44` 쿼리를 같은 식으로. `:45-46` 정수 검사는 그대로.

## §5 만료 안내·소멸 cron
`src/app/api/v2/cron/token-lot-expiry/route.ts` (새): `src/app/api/v2/cron/subscription-renewal/route.ts:1-24` 와 같은 모양(ERROR_MESSAGES 두 개, requireCronSecret, HttpError 매핑, 그 밖 500 INTERNAL). 처리: `const res = await getPool().query('SELECT app.token_lot_sweep($1::int) AS s', [200]); return Response.json(res.rows[0].s, { status: 200 });`(getPool 은 `@/server/db/pool`).

## §6 운영자 환불 매핑
`apps/admin/src/server/refunds.ts:54`(PAYMENT_NOT_REFUNDABLE 줄) 바로 뒤에 세 줄: `if (msg === 'TOKEN_NOTHING_TO_REFUND') throw new OperatorError(409, 'TOKEN_NOTHING_TO_REFUND');`, 같은 모양으로 `TOKEN_REFUND_WINDOW_CLOSED`(409), `TOKEN_PARTIAL_REFUND_UNSUPPORTED`(409). 그 밖의 줄은 바꾸지 않는다(PortOne 취소는 지금처럼 금액 없이 전액).

## §7 끝내기
verify 를 포그라운드로 끝까지 돌려 exit 0 을 확인한다(PG 가 ECONNREFUSED 5432 면 멈추고 보고 — 코드를 바꿔 우회하지 마라). 실패하는 기존 시험이 owns 의 회귀 확인용 파일이면 그 시험을 고치지 말고 멈추고, 시험 이름·오류 원문을 보고서에 적는다. `REPORT_PGR70-TOKBUY.md`: 바뀐 파일과 줄 수, §0 구현 전 실패 이름, verify 단계별 결과(파일별 통과 수), 남은 막음 표(파일:줄, 기다리는 기능 — 이번 계약은 `0062` begin 의 TOKEN_PARTIAL_REFUND_UNSUPPORTED 1건, 기다리는 기능 = PortOne 부분 취소). 그다음 owns 파일과 PLAN.md 만 `git add` 하고 레인 브랜치 rebuild/pgr70-tokbuy 에 커밋 1개: `git commit -m "feat(billing): PGR70 v2 AI 토큰 구매 서버(견적·결제 적립·묶음 차감·만료 cron·미사용 환불)"`. push 금지.

## 설계 대비 정정 (실제 코드와 다른 곳 — 아래와 다르게 구현 금지)
- 설정 키: SPEC `token.price_milli_krw`·`token.discount_pct_5k/10k`·`token.max_quantity` 는 `0055_platform_setting.sql:4` CHECK(`token_cost|billing` 접두어, 숫자 불가)에 막혀 저장되지 않는다 → `billing.token_price_milli_krw`, `billing.token_discount_pct_mid`, `billing.token_discount_pct_high`, `billing.token_max_quantity`.
- SPEC T1-4 '단가 2,000밀리원 → 1,000개 1,800원' 은 계산 오류다 → 1,000 × 2원 = 2,000원(1,000개는 할인 없음). Q3 로 고정.
- SPEC T1-3(레거시 float 식과 전 구간 비교)은 폐기: 할인 구간 자체가 레거시(1k/3k/5k)와 달라 비교가 의미 없다.
- 결제 확정 줄 번호: SPEC `effects.ts:14-56`·분기 `:26` → 실제 applyPaid `src/server/billing/payments/effects.ts:21-102`, 분기 자리 `:31` 뒤. PGR65A 이후 `:87` 에 `set_company_modules_access('ON')` 가 무조건 불리므로 분기는 반드시 그 앞(인보이스 갱신 `:33` 앞)이어야 한다.
- applyFailed 분기 불필요: SPEC F3 은 토큰이면 인보이스 VOID 를 건너뛰라 했지만 `effects.ts:117-122` 는 `WHERE id = NULL` 이라 0행으로 끝난다 → 수정하지 않는다(C3·C4 로 고정).
- 부분 환불 범위 축소: SPEC F6 의 '환불액 = 결제액 × 남은 ÷ 산 수량, PortOne 부분 취소, payment PARTIALLY_REFUNDED' 대신 이번 계약은 미사용 전량만 → 환불액 = 결제 전액, `src/server/billing/portone/client.ts:72-83` 무수정(전액 취소), payment 는 기존대로 REFUNDED(`0052:116-118`). 일부 사용은 409 TOKEN_PARTIAL_REFUND_UNSUPPORTED(open).
- begin 반환값은 바꾸지 않는다(SPEC 의 amountKrw·tokenQty 추가 폐기 — 전액 환불이라 refunds.ts 가 쓸 데가 없다).
- 가용 잔액: SPEC 식(원장 − 보류 − 만료 미소멸)은 환불 중(REFUNDING) 묶음을 빼지 않아, 환불 대기 중에 그 토큰을 써 버리고 환불이 끝나면 잔액이 음수가 된다 → REFUNDING 묶음의 남은 수량도 뺀다(§1-4, R7).
- 만료 cron: SPEC F5 의 '후보는 DEFINER 로 읽고 회사별 withRequest(actor = 결제한 회원)' 는 1년 뒤 그 회원이 비활성이면 영원히 errors 가 된다 → 회사를 가로지르는 처리 전체를 SECURITY DEFINER `app.token_lot_sweep` 하나에서 한다(`0052` operator_refund_finish 처럼 요청 문맥 없이 원장·outbox 를 쓴다). 잠금 순서는 차감 경로(`tokens.ts:24` 회사 잠금 → 묶음 행)와 같게 회사 잠금을 먼저, 행 잠금을 나중에 잡는다(반대로 하면 교착).
- SECURITY INVOKER 함수(`token_available`, `token_lot_allocate`)도 GRANT EXECUTE 가 필요하다(`tests/pg/sec_hardening.test.ts:91-104` — 마이그레이션 뒤 만든 함수는 PUBLIC 실행이 막힌다).
- `renewal.ts:56-61` 직전 결제 조회에 `kind = 'SUBSCRIPTION'` 을 더하라는 SPEC 은 폐기: 이미 subscription_invoice JOIN 이라 인보이스 없는 토큰 결제는 빠지고, 그 파일은 PGR65A 소유 영역이다. 같은 이유로 `moduleQuote.ts:130-135`, `profile.ts:16-20`, `profileSubscription.ts:8-12` 도 무수정(C6·C7 로 고정).
- 0059 `notify_billing_event` 는 SECURITY DEFINER 가 아니다(`0059:3-7`) → 재정의도 같은 선언 그대로 복사한다.
- F7(잔액·묶음 조회 라우트)·F9(운영자 설정 화면)·`apps/admin/src/server/platformSettings.ts:6-18` 키 목록은 다음 계약(화면) 몫. 그 전까지 운영자 화면에서는 토큰 가격 키가 안 보이고 기본값(1.5원, 10%, 15%, 100만 개)으로 동작한다.
- 묶음 표에는 branch_id·cancelled_* 칸을 두지 않는다(지점 무관, 취소는 status 로 표현). SPEC F8 의 `_record_template` 는 `0054` billing_key 모양으로 대체.

## 금지
- 이미 적용된 마이그레이션(0001~0061) 수정 금지. `0052_refund_operator.sql:16-166`, `0057_platform_setting_billing_keys.sql:3-58`, `0059_billing_notification_trigger.sql:3-69` 는 0062 에서 복사·추가만 하고 기존 분기의 문구·범위·검사 순서를 바꾸지 마라(`tests/pg/pgr67_billing_notify.test.ts`, `tests/pg/pgr60_platform_setting.test.ts`, `tests/pg/w4_bs2_refund.test.ts` 가 그대로 통과해야 한다).
- `src/server/billing/payments/prepare.ts`, `src/server/billing/quote.ts`, `src/server/billing/schemas.ts`, `src/server/billing/autopay/renewal.ts`, `src/server/billing/payments/reconcile.ts`, `src/server/billing/portone/client.ts`, `src/server/billing/profile.ts`, `src/server/auth/profileSubscription.ts`, `src/server/billing/modules/moduleQuote.ts`, `apps/admin/src/server/refundReconcile.ts` 수정 금지. 호출부 `src/server/ai/w4/execute.ts:35`, `:107`, `src/server/sales/businessCardOcr.ts:52`, `:80` 수정 금지.
- 옛 Firestore 토큰 결제 경로 `src/app/api/portone/prepare-token-purchase/**`(route.ts, tokenPricing.ts)와 `src/app/api/portone/**` 의 다른 라우트, `vercel.json` 수정·삭제 금지.
- 화면 수정 금지(다음 계약 몫): `src/app/[lang]/settings/billing/**`, `src/components/**`, `apps/admin/src/components/**`, `apps/admin/src/app/**`, `apps/admin/src/server/platformSettings.ts`. 새 GET `/api/v2/billing/tokens`(잔액·묶음 목록) 만들기 금지.
- 클라이언트가 보낸 금액·단가·할인율을 받는 칸 추가 금지(스키마는 quantity 하나, `.strict()`). 금액 계산에 Number 곱셈·Math.round 금지 — bigint 정수 연산만.
- 기능 삭제·항상 503/throw 로 바꾸기 금지. 기존 시험의 단언 삭제·완화·skip·기대값 변경 금지, owns 의 회귀 시험 파일 수정 금지. TOKEN_PARTIAL_REFUND_UNSUPPORTED 말고 다른 새 거부 코드로 기존에 되던 환불(구독 결제 전액 환불, `tests/pg/w4_bs2_refund.test.ts:82-96`)을 막지 마라.
- 새 SECURITY DEFINER 함수에서 search_path 생략·PUBLIC 실행 허용·`EXCEPTION WHEN OTHERS` 금지. RLS 끄기(`SET row_security = off`, `DISABLE ROW LEVEL SECURITY`) 금지. 차감 경로에서 회사 잠금(`src/server/ai/w4/tokens.ts:24`) 제거 금지.
- `process.env.VITEST`·`NODE_ENV` 같은 시험용 런타임 분기를 `src/`·`apps/` 에 넣기 금지.
- owns 밖 커밋 금지, push 금지, 백그라운드 실행 금지, BOM 금지.


## 재시도 §R (attempt 2) — 이것만 한다. 1차 커밋 7ab97bb2 의 나머지는 건드리지 마라
- 실패: verify 중 `tests/pg/pgr3_9_registry.test.ts:332` `expected 1 to be +0`. 원인(클로드 확정): `db/migrations/0062_token_purchase.sql:9` 이 `app.refund.token_qty` 를 추가했는데, 이 열 이름이 `tests/pg/pgr3_9_registry.test.ts:35-36` HIDDEN_PATTERN(`token`)에 걸리고 refund 자원(`src/server/resources/domains/subscription_ai_portal_pay.ts:35-49`)에 hiddenColumns 가 없다.
- 고칠 것: `src/server/resources/domains/subscription_ai_portal_pay.ts` 의 refunds 자원에서 `filters: ['payment_id', 'status'],`(:48) 바로 다음 줄에 `hiddenColumns: ['token_qty'],` 한 줄 추가. 다른 줄 변경 금지.
- 금지: `pgr3_9_registry.test.ts` 수정(패턴·단언·skip), 열 이름 변경, 0062 수정, 다른 자원 변경.
- 완료: verify 전체 exit 0 → `git add src/server/resources/domains/subscription_ai_portal_pay.ts REPORT_PGR70-TOKBUY.md` 후 `fix(billing): PGR70 재시도 refund.token_qty 숨김 열 등록` 으로 커밋. 보고서 끝에 재시도 절(바꾼 줄·verify 결과)을 덧붙인다. push 금지.
