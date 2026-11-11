---
intent: PGR49-BS1 포트원 v2 결제 1건(구독 인보이스 결제)의 서버 흐름 prepare·verify·webhook 을 Postgres v2 에 만든다 — 금액은 서버 견적만 믿고, PAID 전이는 PENDING 가드 1회, 효과는 같은 트랜잭션.
risk: high
owns:
  - db/migrations/0048_payment_portone.sql
  - src/server/outbound/hosts.ts
  - src/server/billing/portone/client.ts
  - src/server/billing/payments/schemas.ts
  - src/server/billing/payments/prepare.ts
  - src/server/billing/payments/confirm.ts
  - src/server/billing/payments/effects.ts
  - src/app/api/v2/billing/payments/prepare/route.ts
  - src/app/api/v2/billing/payments/verify/route.ts
  - src/app/api/v2/billing/payments/webhook/route.ts
  - tests/pg/fixtures/bs1_payment_fixture.ts
  - tests/pg/w4_bs1_payment.test.ts
  - tests/pg/w4_bs1_webhook.test.ts
  - REPORT_PGR49.md
owns_source: "새 파일 13개(마이그레이션·결제 모듈·라우트 3·시험·보고서)는 이 계약이 만든다. 기존 파일 수정은 src/server/outbound/hosts.ts 허용목록 1줄 추가뿐"
tests_checked: "hosts.ts 를 import 하는 시험은 src/server/outbound/*.test.ts 뿐이고 verify 의 npx vitest run src/server/outbound 가 전부 돈다"
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/w4_bs1_payment.test.ts tests/pg/w4_bs1_webhook.test.ts tests/pg/w4_b_quote.test.ts tests/pg/sec_hardening.test.ts && npx vitest run src/server/outbound && node scripts/harness/line-guard.mjs && npm run lint
attempt: 1
open:
  - 포트원 콘솔의 웹훅 URL 은 지금 옛 /api/portone/webhook 이다. 새 경로 전환은 운영 설정이라 이 계약 밖(배포 전 사장님 확인).
  - 토큰 구매 결제는 Postgres 에 토큰 단가 원천이 없어(옛 단가는 Firestore fetchTokenPricing) B-S2 로 미룬다.
  - 결제 준비 멤버가 웹훅 도착 전 비활성화되면 웹훅이 500 으로 재전송된다. 미결 PENDING 대사(reconcile) 배치는 B-S2.
---

# PGR49-BS1 포트원 v2 결제 서버 (구독 인보이스 1건)

기준 저장소: 레인 `A:/lanes/pgr49-bs1` (브랜치 rebuild/pgr49-bs1, 시작 749b022a). 아래 파일:줄은 749b022a 기준이다.

## 확정 사실 (조사 완료 — 다시 조사하지 말 것)
- `app.payment` = `db/migrations/0001_init.sql:2793-2803`. 공통 열(`_record_template` 0001:124-138: company_id, branch_id, tax_unit_id, created_at/by, updated_at/by, cancelled_*, row_version) + id, subscription_invoice_id, provider, provider_payment_id, amount_krw(>0), paid_at, status(PENDING/PAID/FAILED/PARTIALLY_REFUNDED/REFUNDED), unique(company_id, provider, provider_payment_id). RLS 강제(0001:3860-3897, `company_id = app.current_company_id()`).
- `app.subscription_invoice` = 0001:2780-2791 (invoice_no, subscription_id, billing_period_start/end, amount_krw, tax_amount_krw, status text default 'DRAFT', unique nulls not distinct(company_id, tax_unit_id, invoice_no)).
- `app.subscription` = 0001:2747-2757 (billing_account_id, plan_version_id, starts_on, ends_on, status CHECK TRIAL/ACTIVE/PAST_DUE/SUSPENDED/CANCELLED/EXPIRED).
- `app.company` = 0001:59.
- `app.outbox_event` = 0001:1487-1503, unique(company_id, topic, dedupe_key). 공용 헬퍼 없음 — INSERT 형식은 `src/server/groupware/w4/documents.ts:99-104` (id = `app.uuidv7()`, 열 company_id, topic, aggregate_type, aggregate_id, dedupe_key, payload) 를 그대로 따른다.
- 최대 마이그레이션 = `0047_access_log_review.sql` → 새 번호 0048. 새 테이블 권한 예시 = 0047:38 (`grant select, insert on ... to cobil_app`). 앱 풀 사용자 = cobil_app (`src/server/db/pool.ts:8`).
- `defineRoute` = `src/server/http/defineRoute.ts:15`, 옵션 = `src/server/http/types.ts:22-32`, 핸들러 ctx = types.ts:16-20 (`client`, `user_id`, `companyId`, `memberId`, `input`). Bearer 필수(defineRoute.ts:20-21), `x-company-id` 필수(:33), 쓰기는 Idempotency-Key 필수(:37-38)이고 같은 키 재요청은 저장 응답 재생(:124-154). `action`+`resourceType` 이 있으면 권한 검사(:93-101). 예시 라우트 = `src/app/api/v2/billing/quote/route.ts:5-12`.
- 트랜잭션 = `src/server/db/withRequest.ts:5` `withRequest(ctx:{user_id, companyId, branchId?}, fn)` → `app.begin_request(user, company, branch)` (0031_branch_scope.sql:94) 는 user_id 로 member.id 또는 auth_user_id 를 받고 활성 멤버십을 요구한다.
- `safeFetch` = `src/server/outbound/send.ts:23`, 허용 호스트 정적 목록 = `src/server/outbound/hosts.ts:7-10` (현재 koreaexim 2개). api.portone.io 없음. `send.test.ts` 는 koreaexim 호출만 단언하고 목록 전체를 단언하지 않는다.
- 웹훅 서명 검증 = `src/app/api/portone/webhook/verify.ts:23` `verifyPortOneWebhookSignature({webhookId, webhookTimestamp, webhookSignature, rawBody, webhookSecret, toleranceSeconds})` → `{valid, error?, status?}`. 순수 함수 — import 해서 재사용한다(복사·수정 금지).
- 견적 = `src/server/billing/quote.ts:6` `calculateQuote(client, companyId, input)` → `{currency:'KRW', amountKrw, taxAmountKrw, totalKrw, startsOn, endsOn, planVersionId, seats}` (금액은 string). 입력 스키마 = `src/server/billing/schemas.ts:3-11` `quoteInputSchema` (이미 `.strict().refine(...)` — 다시 `.strict()` 를 붙일 수 없다).
- 환경변수 이름(옛 코드와 동일하게 재사용): `PORTONE_API_SECRET`, `PORTONE_WEBHOOK_SECRET`, `NEXT_PUBLIC_PORTONE_STORE_ID`.
- 범용 리소스 API 의 payments·token-ledgers 는 readOnly (`src/server/resources/domains/subscription_ai_portal_pay.ts:5-33`) — 이 계약에서 건드리지 않는다.

## §0 실패하는 시험 먼저 (할 일 1번)
구현 전에 아래 두 시험 파일과 픽스처를 먼저 쓰고, `npx vitest run -c vitest.pg.config.mts tests/pg/w4_bs1_payment.test.ts` 가 실패하는 것을 확인한 뒤 구현한다.

공통 목 방식(두 시험 파일 맨 위):
```ts
vi.mock('@/server/outbound', async (orig) => ({ ...(await orig<typeof import('@/server/outbound')>()), safeFetch: vi.fn() }));
```
그리고 `globalThis.fetch` 를 호출되면 throw 하는 vi.fn 으로 바꾼다(`src/server/ai/w4/outbound.test.ts:14-20` 방식). 포트원 응답은 `vi.mocked(safeFetch).mockImplementation` 으로 URL 별(조회 `GET https://api.portone.io/payments/{id}`, 취소 `POST https://api.portone.io/payments/{id}/cancel`) 응답 `new Response(JSON.stringify(...), {status})` 을 돌려준다.

`tests/pg/fixtures/bs1_payment_fixture.ts` (200줄 이하):
- `seedBillingForCompany(client, companyId)`: tax_code VAT10(rate 0.1) + plan_version(price_krw 100000, features `{"maxStaff":10}`, valid_from '2026-01-01') + billing_account + subscription(status 'ACTIVE', starts_on '2026-01-01') 삽입, `{planVersionId, subscriptionId}` 반환. 삽입 SQL 은 `tests/pg/w4_b_quote.test.ts:16-20,32-36` 과 `src/server/billing/bootstrap.ts:10-16,57-62` 형식을 따른다. 견적 입력 = `{planVersionId, seats:1, startsOn:'2026-12-01', endsOn:'2026-12-31'}` 상수 `QUOTE_INPUT` 로 내보낸다. 이 견적의 totalKrw 를 시험 첫 단계에서 `calculateQuote` 로 직접 계산해 `EXPECTED_TOTAL` 로 쓴다(숫자를 하드코딩하지 않는다).
- `grantPayment(client, companyId, memberId)`: permission_grant 에 (create, payment), (update, payment) COMPANY 범위 삽입(`tests/pg/fixtures/pgr3_0_fixture.ts:96-104` 형식).
- `portoneMock()`: `{ payments: Map<id, {id,status,storeId,amount:{total},currency,paidAt}>, cancels: string[], lookups: string[], cancelStatus: number }` 상태와, 그 상태로 응답하는 `safeFetch` 구현 함수를 돌려준다.
- `signWebhook(secret, body)`: verify.ts 본문을 읽고 같은 산식(서명 대상 `${id}.${ts}.${rawBody}`, HMAC-SHA256, 키 = `whsec_` 뒤 base64 디코드, 헤더 값 `v1,<base64sig>`)으로 `{'webhook-id','webhook-timestamp','webhook-signature'}` 헤더를 만든다.
- 시험 env(beforeAll 에서 설정, afterAll 에서 원복): `PORTONE_API_SECRET='test_secret'`, `PORTONE_WEBHOOK_SECRET='whsec_'+Buffer.from('test_whsec_key_32bytes_long_xxxxx').toString('base64')`, `NEXT_PUBLIC_PORTONE_STORE_ID='store-test'`.

`tests/pg/w4_bs1_payment.test.ts` (initTestDb('w4_bs1_pay'), 라우트 `POST` 를 `makeReq` 로 직접 호출):
1. `it('prepare: 요청 body 에 금액 필드가 섞이면 400, 행 0')` — QUOTE_INPUT + `amountKrw: 1` → status 400, payment 행 0, subscription_invoice 행 0.
2. `it('prepare: 서버 견적 금액으로 PENDING 생성')` — 201, 응답 `amountKrw === EXPECTED_TOTAL`, `currency === 'KRW'`, `storeId === 'store-test'`, `paymentId` 가 `/^cbl_[0-9a-f]{32}$/`; DB: payment 1행 status 'PENDING', amount_krw::text = EXPECTED_TOTAL, provider 'PORTONE', expires_at > now(); subscription_invoice 1행 status 'ISSUED'; payment_webhook_route 1행(target_company_id = companyAId).
3. `it('prepare: 같은 Idempotency-Key 재요청은 같은 paymentId, 행 1개')`.
4. `it('verify: 금액 위변조면 취소 호출 + FAILED + 효과 0건')` — 포트원 조회 amount.total 1000 → 200 `{status:'FAILED', reason:'AMOUNT_MISMATCH'}`; `cancels` 길이 1, 값 = paymentId; payment.status 'FAILED', failure_reason 'AMOUNT_MISMATCH'; invoice.status 'VOID'; subscription 의 plan_version_id·starts_on·ends_on·row_version 이 prepare 전 값과 같음; outbox topic 'payment_paid' 0행, 'payment_failed' 1행.
5. `it('verify: storeId 불일치 / currency 불일치도 취소 + FAILED')` — 각각 reason 'STORE_MISMATCH' / 'CURRENCY_MISMATCH', 취소 1회씩.
6. `it('verify: 정상 → PAID, 효과 1건; 두 번째 verify 는 효과 추가 없음')` — 1회차 `{status:'PAID'}`; payment 'PAID', paid_at = 포트원 paidAt; invoice 'PAID'; subscription.status 'ACTIVE', starts_on '2026-12-01', ends_on '2026-12-31'; outbox 'payment_paid' 1행. 2회차(다른 Idempotency-Key) `{status:'PAID', alreadyProcessed:true}`; outbox 'payment_paid' 여전히 1행; `lookups` 길이 1 그대로.
7. `it('verify: 만료 뒤 결제(paidAt > expires_at)는 취소 + FAILED(EXPIRED)')` — 관리자 연결(adminConfig)로 expires_at 을 `now() - interval '1 minute'` 로 UPDATE 후 포트원 PAID(paidAt=현재 ISO) → 취소 1회, reason 'EXPIRED', 효과 0.
8. `it('verify: 포트원 READY 이면 PENDING 유지, 취소 0')` — 응답 `{status:'PENDING'}`, payment·invoice·outbox 변화 없음.
9. `it('verify: 포트원 FAILED/CANCELLED 이면 취소 호출 없이 FAILED')` — reason 'PORTONE_FAILED' / 'PORTONE_CANCELLED', `cancels` 0.
10. `it('verify: 취소 API 실패면 502, payment 는 PENDING 유지')` — cancelStatus 500, 금액 위변조 → 라우트 502, body code 'PORTONE_CANCEL_FAILED'; payment 'PENDING', invoice 'ISSUED', outbox 0행.
11. `it('verify: 다른 회사 paymentId 는 404, 포트원 호출 0')` — 회사 B 사용자(seed 의 회사 B 사용자, 회사 B 에 grantPayment)로 회사 A 의 paymentId → 404 'PAYMENT_NOT_FOUND', `lookups` 0, 회사 A payment 'PENDING'.
12. `it('verify: 권한 없는 멤버는 403, 부수효과 0')` — seed 의 권한 없는 사용자.
13. `it('prepare: 구독이 없는 회사는 409 SUBSCRIPTION_REQUIRED, 행 0')`.

`tests/pg/w4_bs1_webhook.test.ts` (initTestDb('w4_bs1_wh')):
1. `it('서명이 틀리면 401, 포트원 호출·행 변화 0')` — 틀린 서명, 헤더 누락 각각. `lookups` 0, payment 'PENDING', outbox 행 수 불변.
2. `it('정상 서명 Transaction.Paid → 200, PAID, 효과 1건')`.
3. `it('같은 웹훅 재수신 → 200, 효과 추가 없음')`.
4. `it('웹훅·verify 동시 실행 → 효과 정확히 1건')` — `Promise.all([webhookPOST(req1), verifyPOST(req2)])`; 둘 다 status < 300; payment 'PAID'; outbox 'payment_paid' 1행; subscription.row_version 증가량 1; `lookups` 길이 1.
5. `it('모르는 paymentId → 200 {ignored:true}, 부수효과 0')`.
6. `it('본문 JSON 이 깨졌거나 data.paymentId 없음 → 400, 부수효과 0')` (서명은 맞게).
7. `it('위변조 금액 웹훅 → 취소 + FAILED, 효과 0')`.

## §1 db/migrations/0048_payment_portone.sql (새 파일)
```sql
alter table app.payment
  add column currency text not null default 'KRW' check (currency = 'KRW'),
  add column expires_at timestamptz,
  add column failure_reason text,
  add column quote_snapshot jsonb;

create table if not exists app.payment_webhook_route (
  provider text not null,
  provider_payment_id text not null,
  target_company_id uuid not null references app.company(id),
  actor_member_id uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  primary key (provider, provider_payment_id)
);
alter table app.payment_webhook_route owner to cobil_owner;
alter table app.payment_webhook_route enable row level security;
alter table app.payment_webhook_route force row level security;
create policy pwr_select on app.payment_webhook_route for select to cobil_app using (true);
create policy pwr_insert on app.payment_webhook_route for insert to cobil_app with check (target_company_id = app.current_company_id());
grant select, insert on app.payment_webhook_route to cobil_app;
```
- `payment_webhook_route` 는 company_id 열이 없는 라우팅 표다(웹훅에는 회사 헤더가 없어 컨텍스트 없이 읽어야 한다). `tests/pg/sec_hardening.test.ts:79-87` 이 app 스키마 모든 표의 RLS 켜짐을 단언하므로 RLS 는 켜고, 읽기 정책은 `using (true)`, 쓰기 정책은 현재 회사로만 제한한다. 소유자 변경 줄은 0047:28 형식. 담는 값은 무작위 paymentId → 회사 id·준비 멤버 id 뿐이다.
- 기존 마이그레이션 파일 수정 금지.

## §2 src/server/outbound/hosts.ts:7-10
`STATIC_ALLOWED_HOSTS` 에 `'api.portone.io'` 한 줄 추가. 다른 줄 변경 금지.

## §3 src/server/billing/portone/client.ts (새 파일, 80줄 이하)
```ts
export type PortOnePayment = { id: string; status: string; storeId: string | null; amountTotal: number | null; currency: string | null; paidAt: string | null };
export async function getPortOnePayment(paymentId: string): Promise<PortOnePayment>
export async function cancelPortOnePayment(paymentId: string, reason: string): Promise<void>
```
- 기본 URL 상수 `https://api.portone.io`. 조회 `GET /payments/${encodeURIComponent(paymentId)}`, 취소 `POST /payments/${encodeURIComponent(paymentId)}/cancel` (body `JSON.stringify({ reason })`, `content-type: application/json`).
- 헤더 `Authorization: 'PortOne ' + process.env.PORTONE_API_SECRET`. 시크릿이 비었으면 `throw new HttpError(503, 'PORTONE_NOT_CONFIGURED', '결제 설정이 없습니다')` (HttpError = `src/server/http/errors.ts:1`).
- 호출은 `import { safeFetch } from '@/server/outbound'` 의 safeFetch 만, 형식 `safeFetch(url, { method, headers, body, timeoutMs: 10000 })` (timeoutMs 는 두 번째 인자 SafeFetchInit 의 필드, send.ts:7). `@/server/outbound/send` 직접 import 금지(시험 목이 빠진다).
- 조회 응답 매핑: `status ← body.status`, `storeId ← body.storeId ?? null`, `amountTotal ← body.amount?.total ?? null`, `currency ← body.currency ?? null`, `paidAt ← body.paidAt ?? null`.
- 조회 비 2xx 또는 safeFetch 예외 → `HttpError(502, 'PORTONE_LOOKUP_FAILED', ...)`. 취소 비 2xx 또는 예외 → `HttpError(502, 'PORTONE_CANCEL_FAILED', ...)`.
- 오류 메시지에 시크릿, Authorization 헤더, 응답 본문을 넣지 않는다. console.* 호출 없음.

## §4 src/server/billing/payments/schemas.ts (새 파일)
```ts
export const preparePaymentSchema = quoteInputSchema;   // 이미 strict — 그대로 재사용
export const verifyPaymentSchema = z.object({ paymentId: z.string().min(1).max(100) }).strict();
export const portoneWebhookSchema = z.object({ type: z.string(), data: z.object({ paymentId: z.string().min(1).max(100) }).passthrough() }).passthrough();
export const PAYMENT_PROVIDER = 'PORTONE';
export const PAYMENT_TTL_MINUTES = 30;
```

## §5 src/server/billing/payments/prepare.ts (새 파일, 120줄 이하)
```ts
export async function preparePayment(client: PoolClient, ctx: { companyId: string; memberId: string }, input: z.infer<typeof preparePaymentSchema>): Promise<{ paymentId: string; storeId: string; amountKrw: string; currency: 'KRW'; expiresAt: string; orderName: string }>
```
순서(전부 인자 client = defineRoute 트랜잭션 안):
1. `const storeId = process.env.NEXT_PUBLIC_PORTONE_STORE_ID`; 비었으면 `HttpError(503, 'PORTONE_NOT_CONFIGURED')`.
2. `const quote = await calculateQuote(client, ctx.companyId, input)` — 금액 출처는 이 함수 하나.
3. `BigInt(quote.totalKrw) <= 0n` → `HttpError(400, 'PAYMENT_NOT_REQUIRED')`.
4. 구독 조회: `SELECT id FROM app.subscription WHERE company_id = $1 AND cancelled_at IS NULL ORDER BY starts_on DESC, created_at DESC, id DESC LIMIT 1`. 0행 → `HttpError(409, 'SUBSCRIPTION_REQUIRED')`.
5. `const paymentId = 'cbl_' + randomUUID().replace(/-/g, '')` (`node:crypto`).
6. subscription_invoice INSERT: company_id, created_by = ctx.memberId, invoice_no = paymentId, subscription_id, billing_period_start = quote.startsOn, billing_period_end = quote.endsOn, amount_krw = quote.amountKrw, tax_amount_krw = quote.taxAmountKrw, status 'ISSUED'. RETURNING id.
7. payment INSERT: company_id, created_by = ctx.memberId, subscription_invoice_id, provider 'PORTONE', provider_payment_id = paymentId, amount_krw = quote.totalKrw, currency 'KRW', status 'PENDING', expires_at = `clock_timestamp() + make_interval(mins => $n)` ($n = PAYMENT_TTL_MINUTES), quote_snapshot = `JSON.stringify(quote)`. RETURNING expires_at.
8. payment_webhook_route INSERT ('PORTONE', paymentId, ctx.companyId, ctx.memberId).
9. 반환 orderName = `'구독 ' + quote.startsOn + '~' + quote.endsOn`, expiresAt = ISO 문자열.

## §6 src/server/billing/payments/effects.ts (새 파일, 120줄 이하)
```ts
export type PaymentRow = { id: string; company_id: string; subscription_invoice_id: string; amount_krw: string; expires_at: Date; quote_snapshot: { planVersionId: string; startsOn: string; endsOn: string }; status: string };
export async function applyPaid(client: PoolClient, row: PaymentRow, paidAt: string): Promise<void>
export async function applyFailed(client: PoolClient, row: PaymentRow, reason: string): Promise<void>
```
- applyPaid (순서 고정):
  1. `UPDATE app.payment SET status='PAID', paid_at=$2 WHERE id=$1 AND company_id=$3 AND status='PENDING'` — rowCount !== 1 이면 `throw new HttpError(409, 'PAYMENT_STATE_CONFLICT')`.
  2. `UPDATE app.subscription_invoice SET status='PAID' WHERE id=$1 AND company_id=$2 AND status='ISSUED'` — rowCount !== 1 이면 같은 409.
  3. `UPDATE app.subscription SET plan_version_id=$1, starts_on=$2, ends_on=$3, status='ACTIVE' WHERE company_id=$4 AND id=(SELECT subscription_id FROM app.subscription_invoice WHERE id=$5 AND company_id=$4)` — 값은 row.quote_snapshot 에서만. rowCount !== 1 이면 같은 409.
  4. outbox INSERT (documents.ts:99-104 형식): topic 'payment_paid', aggregate_type 'payment', aggregate_id = row.id, dedupe_key = 'payment_paid:' + row.id, payload `json_build_object('payment_id', ..., 'amount_krw', ..., 'subscription_invoice_id', ...)`.
- applyFailed (순서 고정):
  1. `UPDATE app.payment SET status='FAILED', failure_reason=$2 WHERE id=$1 AND company_id=$3 AND status='PENDING'` — rowCount !== 1 → 409.
  2. `UPDATE app.subscription_invoice SET status='VOID' WHERE id=$1 AND company_id=$2 AND status='ISSUED'`.
  3. outbox topic 'payment_failed', dedupe_key 'payment_failed:' + row.id, payload `{payment_id, reason}`.

## §7 src/server/billing/payments/confirm.ts (새 파일, 120줄 이하)
```ts
export type ConfirmResult = { status: 'PAID' | 'FAILED' | 'PENDING' | 'PARTIALLY_REFUNDED' | 'REFUNDED'; reason?: string; alreadyProcessed?: boolean };
export async function confirmPayment(client: PoolClient, companyId: string, providerPaymentId: string): Promise<ConfirmResult>
```
호출부는 정확히 2곳: §8 verify/route.ts, §9 webhook/route.ts.
1. `SELECT id, company_id, subscription_invoice_id, amount_krw::text AS amount_krw, expires_at, quote_snapshot, status FROM app.payment WHERE company_id=$1 AND provider='PORTONE' AND provider_payment_id=$2 FOR UPDATE` — 0행 → `HttpError(404, 'PAYMENT_NOT_FOUND')`. (FOR UPDATE 가 웹훅·verify 경합을 직렬화한다.)
2. status !== 'PENDING' → `{ status: row.status, alreadyProcessed: true }` 반환(행 상태 그대로). 포트원 호출 없음.
3. `const p = await getPortOnePayment(providerPaymentId)`.
4. 판정 (위에서부터 첫 일치):
   - `p.status === 'FAILED' || p.status === 'CANCELLED'` → `applyFailed(row, 'PORTONE_' + p.status)`, 취소 호출 없음, `{status:'FAILED', reason}`.
   - `p.status !== 'PAID'` → 변경 없음, `{status:'PENDING'}`.
   - `p.storeId !== process.env.NEXT_PUBLIC_PORTONE_STORE_ID` → reason 'STORE_MISMATCH'.
   - `p.currency !== 'KRW'` → 'CURRENCY_MISMATCH'.
   - `p.amountTotal === null || !Number.isSafeInteger(p.amountTotal) || BigInt(p.amountTotal) !== BigInt(row.amount_krw)` → 'AMOUNT_MISMATCH'.
   - `p.paidAt === null || Number.isNaN(Date.parse(p.paidAt)) || new Date(p.paidAt) > row.expires_at` → 'EXPIRED'.
   - 모두 통과 → `applyPaid(row, p.paidAt)`, `{status:'PAID'}`.
   - 불일치 4종(STORE/CURRENCY/AMOUNT/EXPIRED): 먼저 `await cancelPortOnePayment(providerPaymentId, reason)` (실패하면 HttpError 502 가 그대로 던져져 트랜잭션 롤백 → PENDING 유지), 성공 뒤 `applyFailed(row, reason)`, `{status:'FAILED', reason}`.
- 금액 비교는 BigInt 로만(Number 끼리 비교 금지).
- 외부 호출 2회(조회·취소)를 행 잠금 안에서 하는 것은 의도된 직렬화다(최대 약 20초, 풀 10개 — `src/server/db/pool.ts:9`). 잠금 밖으로 옮기지 않는다. 취소 성공 뒤 롤백되어 재시도 때 사유가 'PORTONE_CANCELLED' 로 바뀌는 경우는 허용한다.

## §8 라우트 2개 (defineRoute)
`src/app/api/v2/billing/payments/prepare/route.ts`:
```ts
export const POST = defineRoute({ method: 'POST', action: 'create', resourceType: 'payment', schema: preparePaymentSchema, successStatus: 201,
  handler: async (ctx) => preparePayment(ctx.client, { companyId: ctx.companyId, memberId: ctx.memberId }, ctx.input) });
```
`src/app/api/v2/billing/payments/verify/route.ts`:
```ts
export const POST = defineRoute({ method: 'POST', action: 'update', resourceType: 'payment', schema: verifyPaymentSchema, successStatus: 200,
  handler: async (ctx) => confirmPayment(ctx.client, ctx.companyId, ctx.input.paymentId) });
```
- verify 의 502(취소 실패)는 confirm 이 던진 HttpError 를 defineRoute 가 그대로 응답한다 — 라우트에서 잡지 않는다.

## §9 src/app/api/v2/billing/payments/webhook/route.ts (새 파일, 90줄 이하, defineRoute 쓰지 않음)
```ts
export async function POST(request: Request): Promise<Response>
```
1. `const rawBody = await request.text()`; 헤더 webhook-id / webhook-timestamp / webhook-signature.
2. `verifyPortOneWebhookSignature({ webhookId, webhookTimestamp, webhookSignature, rawBody, webhookSecret: process.env.PORTONE_WEBHOOK_SECRET ?? '' })`. `!valid` → `Response.json({ error: 'INVALID_SIGNATURE' }, { status: result.status ?? 401 })`. 이 단계 전에는 DB·포트원 접근 0.
3. `JSON.parse` 실패 또는 `portoneWebhookSchema.safeParse` 실패 → 400 `{ error: 'INVALID_WEBHOOK_BODY' }`.
4. `getPool().query('SELECT target_company_id, actor_member_id FROM app.payment_webhook_route WHERE provider=$1 AND provider_payment_id=$2', ['PORTONE', paymentId])` (getPool = `src/server/db/pool.ts:14`). 0행 → `Response.json({ ignored: true }, { status: 200 })`.
5. `const result = await withRequest({ user_id: actor_member_id, companyId: target_company_id }, (client) => confirmPayment(client, target_company_id, paymentId))` → 200 `Response.json(result)`.
6. 예외: `HttpError` 이면 그 status 와 `{ error: code }`, 그 밖은 500 `{ error: 'INTERNAL' }`. 로그를 남긴다면 paymentId 와 code 만. 5xx 는 포트원이 재전송한다.
- 웹훅 type 으로 분기하지 않는다 — 어떤 type 이든 confirmPayment 가 포트원 재조회로 판정한다.

## §10 완료 보고
`REPORT_PGR49.md` 에: 바뀐 파일 목록과 줄 수, verify 명령 각 단계 exit code 와 통과 시험 수, §0 시험을 구현 전에 돌렸을 때의 실패 출력 요약 3줄.

## §11 금지 (이름으로)
- 클라이언트 금액 신뢰 금지: prepare 의 금액은 `calculateQuote`(quote.ts:6) 결과만, confirm 의 비교 기준은 DB `payment.amount_krw` 만. 요청 body·웹훅 body 의 금액·storeId·status 를 판정에 쓰는 코드 금지.
- 목 전용 대체 경로 금지: `client.ts` 에 `NODE_ENV === 'test'` 분기, 응답 필드가 없을 때 성공으로 간주하는 기본값, safeFetch 실패 시 `fetch` 재시도 금지.
- PENDING 가드 없는 UPDATE 금지: §6 의 UPDATE 는 `AND status='PENDING'`/`'ISSUED'` 와 rowCount 검사를 뺄 수 없다.
- 취소 실패를 삼키고 FAILED 로 만드는 것 금지(§7 — 돈은 빠졌는데 기록만 실패가 된다).
- 단언 완화 금지: §0 단언을 `toBeDefined`·`toBeTruthy`·skip·기대값 변경으로 바꾸지 않는다. 시험이 실패하면 구현을 고친다.
- 옛 결제 코드 삭제·수정 금지: `src/app/api/portone/**`, `src/lib/billing/portoneBilling.ts` 는 읽기만(verify.ts 는 import 만).
- 200줄 초과 파일 금지 (`scripts/harness/line-guard.mjs`, 기준선 0). 넘으면 파일을 나눈다 — 단언을 지워 줄이지 않는다.
- 비밀값 노출 금지: `PORTONE_API_SECRET`, `PORTONE_WEBHOOK_SECRET`, Authorization 헤더, 웹훅 원문을 console·오류 메시지·outbox payload·REPORT 에 넣지 않는다.
- owns 밖 파일 수정 금지(특히 `src/server/billing/quote.ts`, `src/server/billing/schemas.ts`, `src/server/http/**`, 기존 마이그레이션, `tests/pg/fixtures/pgr3_0_fixture.ts`).
- 커밋 금지(클로드가 검수 후 커밋). BOM 없이 저장.
