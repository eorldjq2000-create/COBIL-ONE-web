---
intent: "PGR79-SUPERSEDE: v2 구독 결제 준비(prepare)가 같은 회사의 이전 결제 대기(PENDING) 건을 무효화하지 않아, 두 건이 모두 결제되면 나중에 확정된 건이 앞 결제의 모듈 상태를 통째로 덮어쓴다(effects.ts:68-84, 0060:56-61). → prepare 에서 회사 단위 잠금 후 이전 구독 결제 대기 건을 FAILED(SUPERSEDED)로 닫고, 그 건이 뒤늦게 결제되면 확인 단계에서 자동 취소한다. 결제 화면 375px 보정(PGR76 후속 소형)을 §5 로 묶는다"
risk: high
base: "8821ac54"
bundle: "PGR76 375px 보정(TokenQuoteSummary·CouponInput 3파일)을 같은 계약 §5 로 묶었다"
owns:
  - src/server/billing/payments/prepare.ts
  - src/server/billing/payments/confirm.ts
  - tests/pg/pgr79_supersede.test.ts
  - tests/pg/w4_bs2_reconcile.test.ts
  - src/app/[lang]/settings/billing/components/TokenQuoteSummary.tsx
  - src/app/[lang]/settings/billing/components/CouponInput.tsx
  - src/app/[lang]/settings/billing/components/__tests__/tokenQuoteSummary.ui.test.tsx
  - REPORT_PGR79-SUPERSEDE.md
owns_source: "클로드 조사(rebuild/pgr35-all HEAD 8821ac54). preparePayment 호출부는 src/app/api/v2/billing/payments/prepare/route.ts:12 하나(withRequest 한 트랜잭션). confirmPayment 는 verify·webhook·reconcile 세 경로가 같은 함수를 부른다. 토큰 결제는 src/server/billing/tokens/prepareTokenPurchase.ts 가 따로 INSERT(kind 'TOKEN'), 자동갱신은 src/server/billing/autopay/renewal.ts:99 가 renewal_key 를 넣어 INSERT. app.payment.status 허용값은 db/migrations/0001_init.sql:2801 뿐(SUPERSEDED 상태 없음) → 새 상태 대신 status 'FAILED' + failure_reason 'SUPERSEDED'(0048 열). kind 열은 0062:4 (기본 'SUBSCRIPTION'), renewal_key 는 0054:52. advisory 잠금 선례는 src/app/api/v2/legal-holds/route.ts:30. 두 PENDING 을 동시에 만드는 기존 시험은 tests/pg/w4_bs2_reconcile.test.ts:279-313(8번) 하나(7번은 조회 여부만 본다)."
tests_checked: "지킬 시험(단언 변경 금지): tests/pg/w4_bs1_payment.test.ts, w4_bs1_webhook.test.ts, w4_bs2_reconcile.test.ts(8번은 §3 의 준비부만 바꾼다), w4_bs2_autopay_renewal.test.ts, w4_bs2_refund.test.ts, pgr65a_module_purchase.test.ts, pgr65a_module_access.test.ts, pgr67_billing_notify.test.ts, pgr70_token_paid.test.ts, pgr70_token_quote.test.ts, src/app/[lang]/settings/billing 아래 시험 전부."
verify: npm run check-i18n && npx tsc --noEmit -p . && npm run typecheck:strict && npx vitest run "src/app/[lang]/settings/billing" && npx vitest run -c vitest.pg.config.mts tests/pg/pgr79_supersede.test.ts tests/pg/w4_bs1_payment.test.ts tests/pg/w4_bs1_webhook.test.ts tests/pg/w4_bs2_reconcile.test.ts tests/pg/w4_bs2_autopay_renewal.test.ts tests/pg/w4_bs2_refund.test.ts tests/pg/pgr65a_module_purchase.test.ts tests/pg/pgr65a_module_access.test.ts tests/pg/pgr67_billing_notify.test.ts tests/pg/pgr70_token_paid.test.ts tests/pg/pgr70_token_quote.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/error-leak-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR79-SUPERSEDE 구독 결제 준비 건 대체 처리 + 375px 보정

## 확정 사실 (클로드 조사 끝 — 다시 조사하지 마라)
- `src/server/billing/payments/prepare.ts:25` 가 잠금 없이 견적을 먼저 계산하고, `:30-36` 구독 조회에 `FOR UPDATE` 가 없으며, 이전 PENDING 을 건드리지 않고 `:44-81` 새 인보이스·결제를 INSERT 한다.
- `src/server/billing/payments/confirm.ts:29-36` 은 결제 행을 `FOR UPDATE` 로 잠근 뒤 `:117` applyPaid 에서 구독 행을 고친다. 즉 확인 경로의 잠금 순서는 **결제 행 → 구독 행**이다. prepare 도 같은 순서를 지켜야 교착이 안 생긴다.
- `confirm.ts:43-54`: status 가 PENDING 이 아니면 바로 돌려준다. 단 `FAILED` + `EXPIRED_UNPAID` 만 포트원을 다시 조회해 PAID 면 `cancelPortOnePayment(providerPaymentId, 'LATE_PAYMENT_AFTER_FAILURE')` 후 `{ status: 'FAILED', reason: 'LATE_PAYMENT_CANCELLED', alreadyProcessed: true }` 를 돌려준다.
- 대사(`reconcile.ts:28-32`)는 payment_webhook_route 를 7일 창으로 훑어 confirmPayment 를 부르므로, SUPERSEDED 건도 7일 동안 매일 재조회된다(EXPIRED_UNPAID 와 같은 동작).
- `effects.ts:114-144` applyFailed 는 outbox `payment_failed` 를 넣고, 이 토픽은 고객 알림이 된다(0059:13, :68). 대체 처리는 고객이 다시 결제하는 정상 흐름이라 **알림을 만들면 안 된다** → applyFailed 를 부르지 말고 §1 의 UPDATE 를 직접 쓴다.
- 줄 수 상한: 모든 파일 200줄 이하(maxFilesOver200 = 0). 지금 prepare.ts 99, confirm.ts 119, w4_bs2_reconcile.test.ts 약 330(이미 200 초과면 줄 수를 늘리지 마라 — §3 은 줄 수 증감 0~+4 안에서), TokenQuoteSummary.tsx 139, CouponInput.tsx 114, tokenQuoteSummary.ui.test.tsx 103.

## §0 할 일 1번: 실패하는 시험부터
`tests/pg/pgr79_supersede.test.ts` 를 새로 만든다. 준비부(import·beforeAll·afterAll·beforeEach·prep/ver 헬퍼)는 `tests/pg/w4_bs1_payment.test.ts:1-49` 를 그대로 복사하고 initTestDb 이름만 `'pgr79_sup'` 로 바꾼다(회사 B 시드·grantPayment 줄은 지워도 된다). 아래 it 를 쓰고 §1 전에 돌려 S1·S3·S4 실패를 보고서에 적는다.

| 이름 | 준비·호출 | 기대 |
|---|---|---|
| S1 `'새 결제 준비는 이전 구독 결제 대기 건을 SUPERSEDED 로 닫고 알림은 만들지 않는다'` | `p1 = await (await preparePOST(await prep())).json()`, `p2 = 같은 방식` | p1 행 `status='FAILED'`, `failure_reason='SUPERSEDED'`; `SELECT status FROM app.subscription_invoice WHERE invoice_no=p1` → `'VOID'`; p2 행 `status='PENDING'`; `SELECT count(*)::int FROM app.outbox_event WHERE topic='payment_failed'` → `0` |
| S2 `'같은 Idempotency-Key 재요청은 대체 처리 없이 같은 paymentId'` | key 하나로 prepare 두 번 | 두 응답 paymentId 같음, 그 행 `status='PENDING'` |
| S3 `'대체된 건이 뒤늦게 결제되면 자동 취소되고 효과 0'` | S1 처럼 p1, p2 준비 → `pMock.payments.set(p1.paymentId, { id: p1.paymentId, status: 'PAID', storeId: 'store-test', amount: { total: Number(EXPECTED_TOTAL) }, currency: 'KRW', paidAt: new Date().toISOString() })` → `verifyPOST(await ver(p1.paymentId))` | 응답 200, 본문 `{ status: 'FAILED', reason: 'LATE_PAYMENT_CANCELLED', alreadyProcessed: true }`; `pMock.cancels` 에 p1.paymentId 1회; `SELECT count(*)::int FROM app.outbox_event WHERE topic='payment_paid'` 가 호출 전과 같음; p1 행 `status='FAILED'` 유지 |
| S4 `'토큰 결제 대기와 자동갱신 결제 대기는 대체하지 않는다'` | p3 준비 → `UPDATE app.payment SET renewal_key='rk_pgr79' WHERE provider_payment_id=p3` (admin client) → `INSERT INTO app.payment (company_id, created_by, provider, provider_payment_id, amount_krw, currency, status, expires_at, quote_snapshot, kind) VALUES ($1, $2, 'PORTONE', 'tok_pgr79', 1100, 'KRW', 'PENDING', now() + interval '30 minutes', '{}'::jsonb, 'TOKEN')` ($1=companyAId, $2=memberAId) → p4 준비 | p3 행 `status='PENDING'`, `tok_pgr79` 행 `status='PENDING'`, p4 행 `status='PENDING'` |
| S5 `'회사 B 의 결제 대기는 회사 A 준비로 바뀌지 않는다'` | 회사 B 시드(`seedBillingForCompany(client, companyBId)`, `grantPayment(client, companyBId, memberBId)`)를 beforeAll 에 두고, B 로 준비 1건 → A 로 준비 1건 | B 건 `status='PENDING'` |

## §1 prepare.ts — 회사 잠금 → 대기 건 잠금 → 구독 잠금 → 견적 → 대체 → INSERT
`preparePayment` 안, `:20-23` storeId 검사 바로 뒤에 아래 순서로 둔다. `:25` 견적 계산은 ③ 뒤로 옮긴다.
1. `await client.query("SELECT pg_advisory_xact_lock(hashtextextended('billing_prepare:' || $1::text, 0))", [ctx.companyId])`
2. `await client.query("SELECT id FROM app.payment WHERE company_id = $1 AND kind = 'SUBSCRIPTION' AND renewal_key IS NULL AND status = 'PENDING' FOR UPDATE", [ctx.companyId])` (결제 행을 구독 행보다 먼저 잠근다 — confirm 과 같은 순서)
3. 기존 `:30-36` 구독 조회 SQL 끝(`LIMIT 1` 뒤)에 `FOR UPDATE` 를 붙인다. 행이 없으면 지금처럼 409 SUBSCRIPTION_REQUIRED.
4. `const quote = await calculateQuote(client, ctx.companyId, input);` 와 `:26-28` 0원 검사를 여기로 옮긴다(코드 그대로).
5. 대체: 
```sql
UPDATE app.payment
   SET status = 'FAILED', failure_reason = 'SUPERSEDED', updated_at = clock_timestamp()
 WHERE company_id = $1 AND kind = 'SUBSCRIPTION' AND renewal_key IS NULL AND status = 'PENDING'
RETURNING subscription_invoice_id
```
   그리고 돌려받은 subscription_invoice_id 들에 대해 `UPDATE app.subscription_invoice SET status = 'VOID', updated_at = clock_timestamp() WHERE company_id = $1 AND status = 'ISSUED' AND id = ANY($2::uuid[])`. outbox INSERT 는 하지 않는다.
6. 이후 `:42-98` 은 그대로.
- 금지: applyFailed 호출(알림이 생긴다), 새 status 값 추가·마이그레이션, kind 'TOKEN' 이나 renewal_key 있는 행을 대체, 견적을 잠금 앞에 남겨 두기.

## §2 confirm.ts — 대체된 건의 늦은 결제 자동 취소
`:45` 조건을 `row.status === 'FAILED' && (row.failure_reason === 'EXPIRED_UNPAID' || row.failure_reason === 'SUPERSEDED')` 로 넓힌다. 본문(`:46-51`)은 그대로 둔다. `:44` ponytail 주석은 남긴다. 다른 줄은 바꾸지 않는다.

## §3 w4_bs2_reconcile.test.ts 8번 준비부
8번(`:279-313`)은 한 회사에 PENDING 두 건을 동시에 두는데, §1 뒤에는 p1 이 SUPERSEDED 로 닫혀 `:308` `expect(p1Row.status).toBe('PENDING')` 가 깨진다. 단언은 그대로 두고 **p1 을 회사 B 결제로 만든다**:
- beforeAll(`:35-36` 근처, `seedBillingForCompany(client, env.seed.companyAId)` 다음 줄)에 `await seedBillingForCompany(client, env.seed.companyBId); await grantPayment(client, env.seed.companyBId, env.seed.memberBId);` 추가.
- 8번 `:280` 을 `const p1 = await (await preparePOST(await makeReq('http://localhost/api/v2/billing/payments/prepare', QUOTE_INPUT, env.seed.userBId, env.seed.companyBId, crypto.randomUUID()))).json();` 로 바꾼다.
- 8번의 다른 줄·다른 it 는 바꾸지 않는다. 이 변경 뒤에도 다른 it 가 회사 B 시드 때문에 깨지면 멈추고 보고한다.

## §4 다른 기존 시험이 깨질 때
verify 의 기존 PG 시험 중 §3 말고 다른 시험이 대체 처리 때문에 실패하면, 그 시험을 고치지 말고 파일:줄과 실패 메시지를 보고서에 적고 멈춘다. 단언 삭제·완화·skip·기대값 변경 금지.

## §5 결제 화면 375px 보정 (A:/lanes/_qa/pgr76_mobile 실측)
- `TokenQuoteSummary.tsx:85` 의 `flex items-center justify-between gap-3` → `flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between`
- `TokenQuoteSummary.tsx:95` 바꾸기 버튼 className 에 `min-h-11 w-full sm:w-auto` 추가
- `TokenQuoteSummary.tsx:119` 의 `flex justify-between items-end` → `flex flex-col gap-3 sm:flex-row sm:justify-between sm:items-end`
- `TokenQuoteSummary.tsx:131` 충전 버튼 className 에 `w-full sm:w-auto justify-center` 추가
- `CouponInput.tsx:99` 입력창, `:105` 쿠폰 적용 버튼 className 에 각각 `min-h-11` 추가
- `tokenQuoteSummary.ui.test.tsx` 에 새 it `'모바일 터치 크기: 바꾸기 버튼 min-h-11, 충전 버튼 w-full'`: cheaperQuantity 가 있는 견적으로 그린 뒤 바꾸기 버튼 className 에 `min-h-11`, 충전 버튼 className 에 `w-full` 이 들어 있는지 단언.
- 다른 클래스·문구는 바꾸지 않는다.

## §6 커밋·보고
- 커밋 하나: `feat(billing): PGR79 결제 준비 대체 처리와 늦은 결제 자동 취소, 375px 보정`. BOM 없이.
- `REPORT_PGR79-SUPERSEDE.md`: §0 실패 기록, 바꾼 파일:줄, verify 결과 끝 20줄, §4 해당 사항.
- 검수자가 먼저 볼 곳: prepare.ts:20-40(잠금 순서), confirm.ts:45(조건), w4_bs2_reconcile.test.ts:280(회사 B 준비).
- push 금지.
