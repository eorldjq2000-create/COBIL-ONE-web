---
intent: "PGR54-AP — B-S2 AP. 빌링키 등록·해지와 구독 자동 갱신 cron을 v2 PG에 만들고, PGR53-RFD 검수 경미 3건(설정 확인 순서·DB 시계·멈춘 환불 정렬)을 같이 고친다."
risk: high
attempt: 1
owns:
  - db/migrations/0053_refund_stuck_fix.sql
  - db/migrations/0054_autopay.sql
  - src/server/billing/portone/client.ts
  - src/server/billing/autopay/billingKeyCrypto.ts
  - src/server/billing/autopay/billingKeys.ts
  - src/server/billing/autopay/renewal.ts
  - src/app/api/v2/billing/billing-keys/route.ts
  - src/app/api/v2/billing/billing-keys/revoke/route.ts
  - src/app/api/v2/cron/subscription-renewal/route.ts
  - apps/admin/src/server/refunds.ts
  - apps/admin/src/server/refundReconcile.ts
  - tests/pg/w4_bs2_refund_fix.test.ts
  - tests/pg/w4_bs2_autopay_key.test.ts
  - tests/pg/w4_bs2_autopay_renewal.test.ts
  - REPORT_PGR54-AP.md
owns_source: "기존 파일 3개 수정(src/server/billing/portone/client.ts 에 함수 추가만, apps/admin/src/server/refunds.ts 에 설정 확인 1줄, apps/admin/src/server/refundReconcile.ts 의 24시간 판정·조회 시각 기록), 새 파일 12개(마이그레이션 2개, autopay 서버 3개, 라우트 3개, 시험 3개, 보고서)."
tests_checked: "client.ts 를 import 하는 곳은 src/server/billing/payments/confirm.ts:3 과 apps/admin/src/server/refunds.ts, apps/admin/src/server/refundReconcile.ts:3 이고 기존 함수는 바뀌지 않는다. refunds.ts·refundReconcile.ts 경로의 시험 tests/pg/w4_bs2_refund.test.ts, tests/pg/w4_bs2_refund_reconcile.test.ts 와 결제 경로 시험 tests/pg/w4_bs1_payment.test.ts, tests/pg/w4_bs1_webhook.test.ts, tests/pg/w4_bs2_reconcile.test.ts, 운영자 셋업 tests/pg/w4_ad_operator.test.ts, SECURITY DEFINER 전수 tests/pg/sec_hardening.test.ts, FK 인덱스 전수 tests/pg/fk_index.test.ts, 민감 열 tests/pg/sensitive_columns_registry.test.ts, RLS 전수 tests/pg/pgr4_i_db.test.ts 를 verify 에 넣었고 수정하지 않는다."
verify: npx tsc --noEmit -p . && npx tsc --noEmit -p apps/admin && npx vitest run -c vitest.pg.config.mts tests/pg/w4_bs2_refund_fix.test.ts tests/pg/w4_bs2_autopay_key.test.ts tests/pg/w4_bs2_autopay_renewal.test.ts tests/pg/w4_bs2_refund.test.ts tests/pg/w4_bs2_refund_reconcile.test.ts tests/pg/w4_bs2_reconcile.test.ts tests/pg/w4_bs1_payment.test.ts tests/pg/w4_bs1_webhook.test.ts tests/pg/w4_ad_operator.test.ts tests/pg/fk_index.test.ts tests/pg/sec_hardening.test.ts tests/pg/sensitive_columns_registry.test.ts tests/pg/pgr4_i_db.test.ts && node scripts/harness/line-guard.mjs && npm run lint
open:
  - none
---
# PGR54-AP 자동결제(빌링키·갱신 cron) + RFD 경미 3건

## 확정 사실 (클로드 조사 끝 — 다시 조사하지 마라)
- 마지막 마이그레이션은 `db/migrations/0052_refund_operator.sql`이다. 새 파일은 0053, 0054 두 개다.
- `app.subscription`(`0001_init.sql:2748-2757`) status CHECK 값: TRIAL, ACTIVE, PAST_DUE, SUSPENDED, CANCELLED, EXPIRED. 열 starts_on date, ends_on date, plan_version_id. 다음 결제일·자동갱신 열은 없다.
- `app.payment`(`0001_init.sql:2793-2802`) 유일 제약 `unique(company_id, provider, provider_payment_id)`. 0048에서 currency, expires_at, failure_reason, quote_snapshot 열이 붙었다.
- 결제 생성 본보기는 `src/server/billing/payments/prepare.ts:20-89`이다.
  - 구독 고르기 쿼리 `:30-36`(company_id, cancelled_at IS NULL, starts_on DESC … LIMIT 1).
  - paymentId 생성 `:42` `'cbl_' + randomUUID().replace(/-/g, '')`.
  - 청구서 INSERT `:44-60`(invoice_no = paymentId, status 'ISSUED'), payment INSERT `:63-81`(quote_snapshot = JSON.stringify(quote)).
- 견적은 `src/server/billing/quote.ts:6` `calculateQuote(client, companyId, {planVersionId, seats, startsOn, endsOn})`이다. 결과 totalKrw(문자열)가 청구 금액이다.
- `src/server/billing/payments/confirm.ts:24` `confirmPayment(client, companyId, providerPaymentId)`는 payment 행을 FOR UPDATE로 잠그고 포트원 GET 결과로 applyPaid / applyFailed를 부른다. 결과 `{status:'PAID'|'FAILED'|'PENDING'|…, reason?, alreadyProcessed?}`. **이 파일은 바꾸지 않는다.**
- `src/server/billing/payments/effects.ts:38-56` applyPaid는 quote_snapshot의 planVersionId·startsOn·endsOn으로 구독을 덮어쓰고 status를 ACTIVE로 바꾼다. 그러니 갱신 cron은 ends_on을 따로 늘리지 않는다.
- 회사 RLS를 넘는 cron 본보기: `src/server/billing/payments/reconcile.ts:21-75`. ① `using (true)` select 정책이 있는 라우팅 표(`0048_payment_portone.sql:8-21`)를 `getPool()`로 읽고 ② 행마다 `withRequest({user_id: actor_member_id, companyId}, fn)`(`src/server/db/withRequest.ts:5`)로 처리한다.
- cron 라우트 본보기: `src/app/api/v2/cron/payment-reconcile/route.ts:1-24`(requireCronSecret, x-cron-secret 헤더).
- 사용자 라우트 본보기: `src/app/api/v2/billing/payments/prepare/route.ts:1-13`(defineRoute, action 'create', resourceType 'payment'). defineRoute 핸들러는 트랜잭션 안에서 돈다.
- 새 회사 테이블 본보기: `db/migrations/0047_access_log_review.sql:1-44`(열 나열, owner cobil_owner, RLS enable+force, `company_id = app.current_company_id()` 정책, grant, audit_mutation 트리거).
- 감사 가림 등록: `select app.register_audit_redaction_column('<table>','<column>');`(`0051_payment_quote_snapshot_redaction.sql:1`).
- 암호화 본보기: `src/server/finance/w4/bankCards.ts:37-48`(aes-256-gcm, 64자리 hex 키, AAD, `[1바이트 버전 | iv 12 | tag 16 | 암호문]`).
- 포트원 클라이언트 `src/server/billing/portone/client.ts`: getAuthHeader `:15-19`(키 없으면 503 PORTONE_NOT_CONFIGURED), getPortOnePayment `:21-48`, cancelPortOnePayment `:50-65`, cancelPortOnePaymentResult `:72-131`(첫 줄 `:76`에서 getAuthHeader).
- 포트원 공식 스펙(openapi.json 확인 끝):
  - 빌링키 조회 `GET /billing-keys/{billingKey}?storeId=` → 본문 `status`('ISSUED'|'DELETED'), `storeId`, `customer.id`.
  - 빌링키 결제 `POST /payments/{paymentId}/billing-key` → body `{billingKey, orderName, amount:{total}, currency:'KRW', customer:{id}}`. 409 본문 type 'ALREADY_PAID'.
  - 빌링키 삭제 `DELETE /billing-keys/{billingKey}?storeId=`.
- 시험 픽스처: `tests/pg/fixtures/bs1_payment_fixture.ts`의 QUOTE_INPUT(`:6`), seedBillingForCompany, grantPayment(`:49`, create·update 권한), portoneMock(`:69`), makeReq. 시험 골격 본보기는 `tests/pg/w4_bs2_reconcile.test.ts:1-60`(safeFetch vi.mock, CRON_SECRET, globalThis.fetch 차단, initTestDb).
- RFD 대사 `apps/admin/src/server/refundReconcile.ts`: 24시간 판정이 앱 시계(`:16` now, `:47-49` ageMs)다. 목록은 `operator_refund_stuck`(`0052_refund_operator.sql:168-180`)이고 created_at ASC LIMIT 50이라, STUCK으로 남은 50건이 영구히 앞을 막는다.

## §0 할 일 1번: 실패하는 시험부터 쓴다
아래 세 시험 파일을 먼저 쓰고, 구현 전에 실패하는지 확인한 뒤 구현한다. 각 파일 200줄 이하.

공통 규칙:
- `vi.mock('@/server/outbound', …safeFetch: vi.fn())`로 포트원 호출을 막는다. 경우별 응답은 시험 파일 안에서 `vi.mocked(safeFetch).mockImplementation`으로 만든다. 빌링키 GET·POST·DELETE 응답도 같은 방식이다.
- `bs1_payment_fixture.ts`는 고치지 마라.
- 시험 파일 beforeAll에서 `process.env.BILLING_KEY_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex')`를 넣는다.

**tests/pg/w4_bs2_refund_fix.test.ts** (RFD 경미 3건) — 운영자 셋업은 `tests/pg/w4_bs2_refund.test.ts`와 같은 방식.

| 이름 | 준비 | 단언 |
|---|---|---|
| F1 키 없음 | PAID 결제 하나, `delete process.env.PORTONE_API_SECRET` 후 환불 요청 | 503 `PORTONE_NOT_CONFIGURED`. refund 0행(PG_REQUESTED 0행), 취소 호출 0회. 끝나면 키 복원 |
| F2 DB 시계 | refund PG_REQUESTED, created_at = now()−25h, GET 'PAID'. `reconcileStuckRefunds({minAgeMinutes:10, now:new Date(Date.now()-48*3600_000)})` | refund FAILED, failure_reason 'NOT_CANCELLED_24H'(옵션 now 와 무관하게 DB 시계로 판정) |
| F3 굶김 방지 | PG_REQUESTED refund 51건(created_at 30분 전~, 모두 GET 'PARTIAL_CANCELLED'). 대사를 두 번 돌린다 | 두 번째 실행에서 GET을 받은 refund_id 집합에 첫 실행에서 빠진 1건이 들어 있다. 51건 모두 last_checked_at NOT NULL |

**tests/pg/w4_bs2_autopay_key.test.ts** — 대상 `POST /api/v2/billing/billing-keys`, `POST /api/v2/billing/billing-keys/revoke`.

| 이름 | 준비 | 단언 |
|---|---|---|
| K1 정상 등록 | GET 응답 200 `{status:'ISSUED', storeId:TEST_ENV 상점, customer:{id:'cmp_'+companyA}}` | 201 `{billingKeyId, autoRenew:true}`. 응답 본문에 billingKey 원문 없음. billing_key 1행 ACTIVE, billing_key_enc 는 원문 바이트를 포함하지 않음(`position(convert_to(원문,'UTF8') in billing_key_enc)=0`). 구독 auto_renew true. subscription_renewal_route 1행 |
| K2 남의 고객 | customer.id = 'cmp_'+companyB | 400 `BILLING_KEY_INVALID`. billing_key 0행, auto_renew false |
| K3 다른 상점 | storeId 'store-other' | 400 `BILLING_KEY_INVALID`. billing_key 0행 |
| K4 삭제된 키 | status 'DELETED' | 400 `BILLING_KEY_INVALID`. billing_key 0행 |
| K5 GET 실패 | GET throw / 404 / 500 | 경우마다 502 `PORTONE_LOOKUP_FAILED`, billing_key 0행 |
| K6 중복 등록 | K1 직후 다른 키로 다시 등록 | 409 `BILLING_KEY_EXISTS`. ACTIVE 1행 그대로 |
| K7 권한 없음 | grantPayment 하지 않은 회원 | 403. billing_key 0행, GET 호출 0회 |
| K8 잘못된 body | billingKey 빈 문자열 / 201자 / 알 수 없는 키 | 경우마다 400. GET 호출 0회 |
| K9 암호화 키 없음 | `delete process.env.BILLING_KEY_ENCRYPTION_KEY` | 503 `BILLING_KEY_ENCRYPTION_NOT_CONFIGURED`. billing_key 0행. 끝나면 복원 |
| K10 해지 | K1 상태에서 revoke, DELETE 응답 200 | 200 `{revoked:true}`. billing_key REVOKED, revoked_at NOT NULL. auto_renew false. DELETE 호출 1회 |
| K11 해지 DELETE 실패 | DELETE throw | 200 `{revoked:true}`. billing_key REVOKED. outbox `billing_key_delete_failed` 1행 |
| K12 해지 대상 없음 | ACTIVE 키 없음 | 404 `BILLING_KEY_NOT_FOUND`. DELETE 호출 0회 |
| K13 다른 회사 격리 | 회사 B 세션으로 회사 A 의 billing_key·subscription_renewal_route SELECT | billing_key 0행. (renewal_route는 using(true)라 보인다 — 열에 키가 없음을 단언: 열 목록에 billing_key 관련 열 없음) |

**tests/pg/w4_bs2_autopay_renewal.test.ts** — 대상 `renewDueSubscriptions()`와 cron 라우트 `POST /api/v2/cron/subscription-renewal`.

공통 준비: 회사 A에 prepare → verify(PAID)로 첫 결제를 끝내고(w4_bs2_reconcile 방식), K1처럼 빌링키를 등록한 다음, 구독 ends_on을 KST 오늘로 바꾼다.

| 이름 | 준비 | 단언 |
|---|---|---|
| N1 성공 | POST 200, GET 'PAID'(금액=새 견적 totalKrw, storeId 일치, paidAt=지금) | 요약 renewed 1. 새 payment PAID 1행(renewal_key='sub:'+id+':'+옛 ends_on), 새 invoice PAID. 구독 starts_on=옛 ends_on+1, ends_on=그 날짜+1개월−1일, status ACTIVE, renewal_attempts 0, next_attempt_at NULL. POST body의 billingKey가 등록한 원문과 같음, amount.total = 새 견적 totalKrw |
| N2 재실행 | N1 직후 다시 실행 | POST 호출 추가 0회, payment 추가 0행 |
| N3 실패 1회 | GET 'FAILED' | payment FAILED, invoice VOID. 구독 PAST_DUE, renewal_attempts 1, next_attempt_at ≈ now+1일(±5분) |
| N4 재시도 일정 | N3에서 next_attempt_at을 과거로 바꿔 2·3·4번째 실패 | attempts 2 → next +3일, attempts 3 → next +7일, attempts 4 → status SUSPENDED, next_attempt_at NULL. SUSPENDED 뒤 실행하면 POST 0회 |
| N5 아직 이름 | next_attempt_at 미래 | POST 0회, payment 추가 0행 |
| N6 UNKNOWN 뒤 재호출 | 1차: POST throw, GET 404 → 2차 실행: POST 409 `{type:'ALREADY_PAID'}`, GET 'PAID' | 1차 후 payment PENDING 1행·attempts 0. 2차에서 **같은 provider_payment_id**로 POST, PAID 1행, PENDING/PAID payment 합계 1행 |
| N7 가격 인상 | 갱신 전에 plan_version.price_krw를 올린다 | POST 0회, payment 추가 0행. outbox `renewal_price_increase` 1행(dedupe 'renewal_price_increase:'+renewal_key). 재실행해도 1행 |
| N8 빌링키 없음 | 키 REVOKED | POST 0회. 요약 skipped 1 |
| N9 auto_renew false | auto_renew false | POST 0회 |
| N10 기간 선점 | 같은 renewal_key로 PENDING payment를 미리 넣어 둔다(provider_payment_id 'cbl_pre') | 새 payment 0행. POST는 'cbl_pre'로 1회 |
| N11 금액 불일치 | GET 'PAID'인데 amount.total 다름 | payment FAILED(AMOUNT_MISMATCH), 취소 호출 1회, attempts 1 |
| N12 cron 라우트 | 비밀값 없음 / 맞음 | 401 `UNAUTHORIZED`·POST 0회 / 200 요약 JSON(scanned, renewed, failed, pending, skipped, errors) |
| N13 다른 회사 | 회사 B는 빌링키 없음, ends_on 오늘 | 회사 B 행 변화 0, POST 0회 |

## §1 `db/migrations/0053_refund_stuck_fix.sql` (RFD 경미 ②③)
1. `ALTER TABLE app.refund ADD COLUMN last_checked_at timestamptz;`
2. `DROP FUNCTION app.operator_refund_stuck(interval, int);` 후 새로 만든다(반환형이 바뀌므로 DROP 필요):
   - 시그니처 `app.operator_refund_stuck(p_min_age interval, p_limit int) RETURNS TABLE(refund_id uuid, provider_payment_id text, created_at timestamptz, older_than_24h boolean)`, `LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = app, pg_temp`.
   - 조건은 그대로(status='PG_REQUESTED' AND created_at <= clock_timestamp() - p_min_age).
   - `older_than_24h = (r.created_at <= clock_timestamp() - interval '24 hours')`.
   - 정렬 `ORDER BY r.last_checked_at ASC NULLS FIRST, r.created_at ASC`, `LIMIT least(p_limit, 100)`.
3. `app.operator_refund_mark_checked(p_refund_id uuid) RETURNS void` — SECURITY DEFINER, search_path 같음. `UPDATE app.refund SET last_checked_at = clock_timestamp() WHERE id = p_refund_id AND status = 'PG_REQUESTED'`.
4. 두 함수 모두 `REVOKE ALL … FROM PUBLIC;` + `GRANT EXECUTE … TO cobil_admin;`. cobil_app GRANT 금지.

## §2 `apps/admin/src/server/refundReconcile.ts` (경미 ②③)
- SELECT에 older_than_24h를 받고, `:47-49`의 ageMs 계산을 지운 뒤 `isOlderThan24h = row.older_than_24h`로 바꾼다. options.now는 시그니처에 남기되 판정에 쓰지 않는다(C1~C8 호출부 호환).
- 건마다 포트원 조회 직후(성공·실패 무관) `SELECT app.operator_refund_mark_checked($1)`을 별도 연결로 부른다. 실패해도 다음 단계로 진행한다.
- 나머지 분기표(`:60-79`)는 그대로.

## §3 `apps/admin/src/server/refunds.ts` (경미 ①)
- requestRefund의 tx1(`operator_refund_begin`) **앞에서** `assertPortOneConfigured()`(§4)를 부른다. 키가 없으면 503 `PORTONE_NOT_CONFIGURED`를 그대로 던져 refund 행이 생기지 않게 한다.

## §4 `src/server/billing/portone/client.ts` — 함수 추가만
기존 함수 `:15-131`은 한 글자도 바꾸지 않는다. 아래를 파일 끝에 추가한다.
```ts
export function assertPortOneConfigured(): void { getAuthHeader(); }

export type PortOneBillingKey = { status: string; storeId: string | null; customerId: string | null };
export async function getPortOneBillingKey(billingKey: string): Promise<PortOneBillingKey>
// GET `${BASE}/billing-keys/${encodeURIComponent(billingKey)}?storeId=${encodeURIComponent(NEXT_PUBLIC_PORTONE_STORE_ID)}`
// throw·4xx·5xx·파싱 실패 → HttpError(502,'PORTONE_LOOKUP_FAILED'). 200 → {status: body.status, storeId: body.storeId ?? null, customerId: body.customer?.id ?? null}

export type BillingPayResult =
  | { kind: 'ACCEPTED' } | { kind: 'ALREADY_PAID' }
  | { kind: 'REJECTED'; code: string } | { kind: 'UNKNOWN'; code: string };
export async function payWithPortOneBillingKey(paymentId: string, input: { billingKey: string; orderName: string; amountTotal: number; customerId: string }): Promise<BillingPayResult>
// POST `${BASE}/payments/${encodeURIComponent(paymentId)}/billing-key`, body {billingKey, orderName, amount:{total}, currency:'KRW', customer:{id}}
// throw → UNKNOWN 'TIMEOUT_OR_NETWORK' / ≥500 → UNKNOWN 'PG_5XX' / 409 type 'ALREADY_PAID' → ALREADY_PAID / 그 밖의 409 → UNKNOWN(type 또는 'CONFLICT') / 그 밖의 4xx → REJECTED(type 또는 'HTTP_<status>') / 2xx → ACCEPTED

export async function deletePortOneBillingKey(billingKey: string): Promise<void>
// DELETE `${BASE}/billing-keys/${encodeURIComponent(billingKey)}?storeId=…`. throw·!ok → HttpError(502,'PORTONE_BILLING_KEY_DELETE_FAILED')
```
모든 새 함수는 getAuthHeader()를 첫 줄에서 부르고 timeoutMs 10000.

## §5 `db/migrations/0054_autopay.sql`
1. `app.billing_key` — 0047 본보기처럼 열을 나열한다: id uuid pk default app.uuidv7(), company_id uuid not null references app.company(id), branch_id, created_at, created_by, updated_at, updated_by, cancelled_at, cancelled_by, cancel_reason, row_version(0047과 같은 정의), provider text not null default 'PORTONE' check (provider='PORTONE'), billing_key_enc bytea not null, status text not null default 'ACTIVE' check (status in ('ACTIVE','REVOKED')), issued_at timestamptz not null default clock_timestamp(), revoked_at timestamptz, `check ((status='REVOKED') = (revoked_at is not null))`.
   - `create unique index billing_key_one_active on app.billing_key(company_id) where status='ACTIVE';`
   - owner cobil_owner, RLS enable+force, 정책 `billing_key_scope` using/with check `company_id = app.current_company_id()`, `grant select, insert, update on app.billing_key to cobil_app;`, audit_mutation 트리거.
   - `select app.register_audit_redaction_column('billing_key','billing_key_enc');`
2. `app.subscription`에 열 추가: `auto_renew boolean not null default false`, `renewal_attempts int not null default 0 check (renewal_attempts between 0 and 10)`, `next_attempt_at timestamptz`.
3. `app.payment`에 `renewal_key text` 추가 + `create unique index payment_renewal_once on app.payment(company_id, renewal_key) where renewal_key is not null and status in ('PENDING','PAID');`
4. `app.subscription_renewal_route` — 0048의 payment_webhook_route와 같은 형식: subscription_id uuid primary key, target_company_id uuid not null references app.company(id), actor_member_id uuid not null, created_at timestamptz not null default clock_timestamp(). `create index subscription_renewal_route_company_idx on app.subscription_renewal_route(target_company_id);`(fk_index 시험용). owner cobil_owner, RLS enable+force, 정책 select to cobil_app using (true), insert·update to cobil_app with check (target_company_id = app.current_company_id()) (update는 using 도 같은 조건), `grant select, insert, update on … to cobil_app`.

## §6 `src/server/billing/autopay/billingKeyCrypto.ts`
- `encryptBillingKey(companyId, plain): Buffer`, `decryptBillingKey(companyId, enc: Buffer): string`.
- 키 `process.env.BILLING_KEY_ENCRYPTION_KEY`(64자리 hex가 아니면 HttpError 503 `BILLING_KEY_ENCRYPTION_NOT_CONFIGURED`). aes-256-gcm, iv 12바이트, AAD `billing-key:v1:${companyId}`, 형식 `[0x01 | iv | tag | 암호문]`(bankCards.ts:42-46과 같다). 버전 바이트가 1이 아니거나 복호화 실패면 HttpError 500 `BILLING_KEY_DECRYPT_FAILED`.
- 평문을 로그·오류 메시지·응답에 넣지 마라.

## §7 `src/server/billing/autopay/billingKeys.ts` + 라우트 2개
**registerBillingKey(client, ctx{companyId, memberId}, {billingKey})** — 순서대로:
1. 암호화 키 확인(encrypt 전에 키 형식 검사 함수를 먼저 부른다 → K9에서 GET 0회가 아니어도 되지만 billing_key 0행이어야 한다).
2. 같은 회사 ACTIVE 키가 있으면 409 `BILLING_KEY_EXISTS`.
3. `getPortOneBillingKey(billingKey)`. status !== 'ISSUED' 또는 storeId !== `process.env.NEXT_PUBLIC_PORTONE_STORE_ID` 또는 customerId !== `'cmp_' + ctx.companyId` → 400 `BILLING_KEY_INVALID`.
4. 구독 고르기(prepare.ts:30-36과 같은 쿼리). 없으면 409 `SUBSCRIPTION_REQUIRED`.
5. billing_key INSERT(billing_key_enc = encryptBillingKey, created_by = memberId). 23505면 409 `BILLING_KEY_EXISTS`.
6. `UPDATE app.subscription SET auto_renew = true, renewal_attempts = 0, next_attempt_at = NULL WHERE id = … AND company_id = …`.
7. subscription_renewal_route INSERT … `ON CONFLICT (subscription_id) DO UPDATE SET actor_member_id = EXCLUDED.actor_member_id, target_company_id = EXCLUDED.target_company_id`.
8. `{billingKeyId, autoRenew: true}` 반환.

**revokeBillingKey(client, ctx)**:
1. ACTIVE 키 `FOR UPDATE`. 없으면 404 `BILLING_KEY_NOT_FOUND`.
2. billing_key status REVOKED, revoked_at = clock_timestamp(). 회사의 구독 전부 `auto_renew = false`.
3. 마지막에 `deletePortOneBillingKey(decryptBillingKey(...))`. 실패하면 던지지 말고 outbox(effects.ts:59-70 형식) topic `billing_key_delete_failed`, aggregate_type 'billing_key', aggregate_id = 키 id, dedupe_key `billing_key_delete_failed:<id>`, payload `{billingKeyId}`(원문 금지), `ON CONFLICT DO NOTHING`.
4. `{revoked: true}` 반환.

**라우트**: `src/app/api/v2/billing/billing-keys/route.ts`(POST, successStatus 201), `src/app/api/v2/billing/billing-keys/revoke/route.ts`(POST, successStatus 200). 둘 다 prepare/route.ts 본보기 그대로 defineRoute, action 'create'(revoke는 'update'), resourceType 'payment'. 스키마: 등록 `z.object({billingKey: z.string().min(1).max(200)}).strict()`, 해지 `z.object({}).strict()`.

## §8 `src/server/billing/autopay/renewal.ts` + cron 라우트
**renewDueSubscriptions(): Promise<{scanned, renewed, failed, pending, skipped, errors}>**
1. `getPool()`로 `SELECT subscription_id, target_company_id, actor_member_id FROM app.subscription_renewal_route ORDER BY created_at LIMIT 500`.
2. 행마다 try/catch(실패하면 errors+1, 다음 행):
   **tx A** `withRequest({user_id: actor_member_id, companyId: target_company_id}, …)`:
   - `SELECT id, ends_on::text, status, plan_version_id FROM app.subscription WHERE id=$1 AND company_id=$2 AND cancelled_at IS NULL AND auto_renew AND status IN ('ACTIVE','PAST_DUE') AND ends_on <= (now() AT TIME ZONE 'Asia/Seoul')::date AND (next_attempt_at IS NULL OR next_attempt_at <= clock_timestamp()) FOR UPDATE SKIP LOCKED`. 0행 → skipped, tx A 끝.
   - ACTIVE billing_key 조회. 없으면 skipped.
   - renewal_key = `'sub:' + id + ':' + ends_on`.
   - 같은 renewal_key의 PENDING payment가 있으면 그 행(provider_payment_id, amount_krw)을 재사용한다(N6·N10). 없으면:
     - 직전 PAID payment(같은 구독 invoice에 묶인 것, paid_at DESC LIMIT 1)의 quote_snapshot에서 planVersionId·seats, amount_krw를 읽는다. 없으면 skipped.
     - startsOn = ends_on + 1일, endsOn = `(startsOn + interval '1 month' - interval '1 day')::date`(SQL로 계산).
     - `calculateQuote(client, companyId, {planVersionId, seats, startsOn, endsOn})`.
     - totalKrw > 직전 amount_krw 이면 outbox `renewal_price_increase`(dedupe `renewal_price_increase:<renewal_key>`, payload `{subscriptionId, previousKrw, newKrw}`, ON CONFLICT DO NOTHING) 후 skipped. **청구하지 않는다.**
     - prepare.ts:42-81과 같은 방식으로 invoice(ISSUED)와 payment(PENDING, renewal_key, expires_at = clock_timestamp() + interval '3 days', quote_snapshot = JSON.stringify(quote))를 넣는다. created_by = actor_member_id. **payment_webhook_route 행은 넣지 않는다.** 23505면 skipped.
   - 반환: {providerPaymentId, amountKrw, billingKey 평문(decrypt), orderName `구독 자동갱신 ${startsOn}~${endsOn}`}.
3. **트랜잭션 밖에서** `payWithPortOneBillingKey(providerPaymentId, {billingKey, orderName, amountTotal: Number(amountKrw), customerId: 'cmp_' + companyId})`. 결과 종류와 무관하게 4단계로 간다(판정은 GET이 한다).
4. **tx B** `withRequest(…)`:
   - `confirmPayment(client, companyId, providerPaymentId)`.
   - PAID → `UPDATE app.subscription SET renewal_attempts = 0, next_attempt_at = NULL WHERE id=… AND company_id=…`; renewed+1.
   - FAILED(이유 무관) → attempts = attempts+1. 새 attempts가 1·2·3이면 status 'PAST_DUE', next_attempt_at = clock_timestamp() + 각각 1일·3일·7일. 4 이상이면 status 'SUSPENDED', next_attempt_at NULL. failed+1.
   - PENDING → 변경 없음, pending+1.
   - 같은 tx B 안에서 처리한다(confirmPayment의 applyPaid/applyFailed와 한 트랜잭션).

**`src/app/api/v2/cron/subscription-renewal/route.ts`** — payment-reconcile/route.ts:1-24를 그대로 따른다(renewDueSubscriptions 호출).

## §9 보고서
`REPORT_PGR54-AP.md`: 바뀐 파일과 줄 수, verify 단계별 결과, 시험 이름별 PASS 목록, 남은 막음 표. 남은 막음 표에는 최소 아래를 적는다:
- PAID 24h→FAILED가 포트원 cancellations를 보지 않음(refundReconcile, 이번 범위 밖)
- cron 3종(payment-reconcile, refund-reconcile, subscription-renewal) 스케줄러 미등록
- refund_stuck·payment_failed·renewal_price_increase·billing_key_delete_failed 소비자 0건
- 레거시 Firestore 빌링키(customerId=uid) 이관 규칙 없음
- 결제 화면에서 SDK에 customerId `cmp_{companyId}`를 넘기는 부분은 B-U 계약

## §10 금지 (파일:줄)
- `src/server/billing/portone/client.ts:15-131` 기존 함수를 고치지 마라. 새 함수는 파일 끝에 추가만 한다.
- `src/server/billing/payments/confirm.ts`, `effects.ts`, `prepare.ts`, `reconcile.ts`를 고치지 마라. 갱신 경로는 confirmPayment를 호출만 한다.
- 갱신 cron에서 구독 ends_on·starts_on을 직접 UPDATE하지 마라(applyPaid가 한다 — 두 번 늘어난다).
- 갱신 금액을 직전 결제 금액이나 요청값에서 가져오지 마라. calculateQuote 결과 totalKrw만 청구한다.
- 가격 인상(N7)이면 청구하지 마라.
- 포트원 호출(GET 빌링키 제외 — defineRoute 핸들러 안 등록 3단계는 허용)을 tx A·tx B 안에서 하지 마라.
- payWithPortOneBillingKey 결과로 payment 상태를 바꾸지 마라. 상태는 confirmPayment(GET)만 바꾼다.
- 빌링키 평문을 DB·로그·응답·outbox payload에 넣지 마라.
- 갱신 결제에 payment_webhook_route 행을 넣지 마라.
- `db/migrations/0001`~`0052`를 고치지 마라.
- 새 SECURITY DEFINER 함수를 cobil_app에 GRANT하지 마라.
- `tests/pg/fixtures/*`와 기존 시험 파일을 고치지 마라. 단언을 지우거나 완화하지 마라(toBe→toBeDefined, skip 포함). 시험이 경로를 안 타게 바꾸지도 마라. 줄 수가 넘치면 새 시험 파일로 나눈다.
- `apps/admin`에서 루트 src를 '@/'로 import하지 마라(상대경로).
- push, 배포, 커밋을 하지 마라. 커밋은 클로드가 검수한 뒤 한다.
