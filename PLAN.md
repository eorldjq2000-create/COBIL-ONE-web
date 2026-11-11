---
intent: "PGR52-RCN — B-S2 첫 조각. 웹훅을 놓친 PENDING 결제를 하루 1회 포트원에 재조회해 PAID/FAILED 로 확정하는 대사 cron 을 만든다. 끝내 결제되지 않은 PENDING 은 만료 24시간 뒤 FAILED(EXPIRED_UNPAID) 로 닫고, 닫은 뒤 늦게 결제된 건은 자동 취소한다."
risk: medium
attempt: 1
owns:
  - src/server/billing/portone/client.ts
  - src/server/billing/payments/confirm.ts
  - src/server/billing/payments/schemas.ts
  - src/server/billing/payments/reconcile.ts
  - src/app/api/v2/cron/payment-reconcile/route.ts
  - tests/pg/w4_bs2_reconcile.test.ts
  - REPORT_PGR52-RCN.md
owns_source: "기존 파일 3개 수정(client.ts, confirm.ts, schemas.ts), 새 파일 4개."
tests_checked: "getPortOnePayment·confirmPayment 를 부르는 곳은 src/server/billing/payments/confirm.ts:50, src/app/api/v2/billing/payments/verify/route.ts:11, src/app/api/v2/billing/payments/webhook/route.ts:59 뿐이다(grep 확인). 이 경로를 타는 시험 tests/pg/w4_bs1_payment.test.ts(13건)·tests/pg/w4_bs1_webhook.test.ts(7건)를 verify 에 넣었고 수정하지 않는다. cron 인증 시험 tests/pg/pgr2d_cron_auth.test.ts 도 verify 에 있다."
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/w4_bs2_reconcile.test.ts tests/pg/w4_bs1_payment.test.ts tests/pg/w4_bs1_webhook.test.ts tests/pg/pgr2d_cron_auth.test.ts && node scripts/harness/line-guard.mjs && npm run lint
open:
  - none
---

# PGR52-RCN 미결 PENDING 결제 대사 cron

## 확정 사실 (조사 끝 — 다시 조사하지 말 것)
- `src/server/billing/payments/confirm.ts:17-24` 가 payment 를 `FOR UPDATE` 로 잡고, `:31-33` 에서 PENDING 이 아니면 `{ status, alreadyProcessed: true }` 를 돌려준다. `:50` 이 `getPortOnePayment`, `:52-56` FAILED/CANCELLED → `applyFailed`, `:58-60` PAID 가 아니면 `{ status: 'PENDING' }`, `:62-85` 불일치면 취소 후 `applyFailed`, `:87` `applyPaid`.
- `src/server/billing/payments/effects.ts` 의 `applyFailed(client, row, reason)` 은 payment FAILED·failure_reason 기록, subscription_invoice ISSUED→VOID, outbox `payment_failed` 를 한 번에 한다. `applyPaid` 는 outbox `payment_paid`(dedupe `payment_paid:`+id) 를 쓴다. 두 함수는 고치지 않는다.
- `src/server/billing/portone/client.ts:21-48` `getPortOnePayment` 은 응답이 ok 가 아니면 상태코드와 무관하게 `HttpError(502,'PORTONE_LOOKUP_FAILED')` 를 던진다(`:30`). 포트원 v2 는 결제창을 한 번도 열지 않은 paymentId 에 404 를 준다 → 지금은 그런 PENDING 이 영원히 502 로 남는다.
- `app.payment_webhook_route`(`db/migrations/0048_payment_portone.sql:8-21`): 열 provider, provider_payment_id, target_company_id, actor_member_id, created_at. select 정책은 `using (true)` 라 회사 컨텍스트 없이 `getPool().query` 로 읽힌다(웹훅 라우트 `src/app/api/v2/billing/payments/webhook/route.ts` 가 이미 이렇게 읽는다). prepare 가 결제마다 1행을 넣는다(`src/server/billing/payments/prepare.ts:85`).
- 회사 컨텍스트로 confirm 을 부르는 방법은 웹훅 라우트 `:57-60` 과 같다: `withRequest({ user_id: actor_member_id, companyId: target_company_id }, (client) => confirmPayment(client, target_company_id, paymentId))` (`src/server/db/withRequest.ts`).
- v2 cron 선례: `src/app/api/v2/cron/fx-collect/route.ts` — `requireCronSecret(req)`(`src/server/cron/requireCronSecret.ts`, 인증 헤더는 `x-cron-secret`), catch 에서 `ERROR_MESSAGES` 에 있는 코드만 `formatErrorResponse` 로 내보내고 나머지는 500 INTERNAL. vercel.json 에는 v2 cron 이 하나도 등록돼 있지 않다 — 이번에도 등록하지 않는다.
- 시험 선례: `tests/pg/w4_bs1_webhook.test.ts:1-56` (safeFetch 를 `vi.mock`, `portoneMock()`, `initTestDb`, `seedBillingForCompany`, `grantPayment`, prepare 로 PENDING 생성). 픽스처는 `tests/pg/fixtures/bs1_payment_fixture.ts`. `portoneMock().payments` 에 없는 paymentId 는 GET 404 를 돌려준다(`:99-103`). cron 인증 시험 방식은 `tests/pg/pgr2d_cron_auth.test.ts:26-47`.

## §0 실패하는 시험 먼저 (할 일 1번)
- §5 의 `tests/pg/w4_bs2_reconcile.test.ts` 를 먼저 쓰고 돌려서, 라우트 import 실패 또는 단언 실패로 빨간 것을 확인하고 그 출력을 보고서에 적는다. 그다음 §1~§4 를 구현한다.

## §1 `src/server/billing/payments/schemas.ts` — 맨 아래에 상수 4개 추가
```ts
export const PENDING_FINAL_GRACE_HOURS = 24;
export const RECONCILE_MIN_AGE_MINUTES = 10;
export const RECONCILE_MAX_AGE_DAYS = 7;
export const RECONCILE_BATCH_LIMIT = 1000;
```

## §2 `src/server/billing/portone/client.ts` — 404 만 구분
- `:30` 의 `if (!res.ok) throw ...` 바로 앞에 한 줄 추가:
  `if (res.status === 404) throw new HttpError(404, 'PORTONE_PAYMENT_NOT_FOUND', '포트원에 결제 건이 없습니다');`
- 그 밖의 상태(500 등)와 네트워크 오류는 지금처럼 502 `PORTONE_LOOKUP_FAILED`. `cancelPortOnePayment` 은 건드리지 않는다.

## §3 `src/server/billing/payments/confirm.ts`
1. `:18-19` SELECT 열 목록에 `failure_reason` 을 추가한다.
2. `:31-33` 의 PENDING 가드를 아래로 바꾼다(PENDING 이 아닌 다른 상태의 동작은 그대로):
   - `row.status === 'FAILED' && row.failure_reason === 'EXPIRED_UNPAID'` 이면 → `lookupOrNull(providerPaymentId)`(아래 3) 로 조회. 결과가 `PAID` 면 `cancelPortOnePayment(providerPaymentId, 'LATE_PAYMENT_AFTER_FAILURE')` 를 부르고 `{ status: 'FAILED', reason: 'LATE_PAYMENT_CANCELLED', alreadyProcessed: true }` 반환. 그 외(null 포함)는 `{ status: 'FAILED', alreadyProcessed: true }` 반환. payment·invoice·outbox 는 어느 경우에도 쓰지 않는다.
     - 이 분기 바로 위에 주석: `// ponytail: EXPIRED_UNPAID 는 대사 창(7일) 동안 매일 재조회된다. 건수가 많아지면 last_checked_at 열로 줄인다.`
   - 그 밖에 PENDING 이 아니면 지금처럼 `{ status: row.status, alreadyProcessed: true }`.
3. 같은 파일 안에 함수 하나 추가: `async function lookupOrNull(id: string)` — `getPortOnePayment(id)` 를 부르고, `HttpError` 이면서 `code === 'PORTONE_PAYMENT_NOT_FOUND'` 일 때만 `null` 반환. 다른 오류는 그대로 다시 던진다.
4. `:50` `const p = await getPortOnePayment(...)` 를 `const p = await lookupOrNull(providerPaymentId);` 로 바꾸고, `:52` 앞에 처리 추가:
   - `p === null` 또는 `p.status` 가 `PAID`·`FAILED`·`CANCELLED` 가 아닐 때(= 지금 `:58-60` 에 해당하는 경우):
     `Date.now() > paymentRow.expires_at.getTime() + PENDING_FINAL_GRACE_HOURS * 3600_000` 이면 `applyFailed(client, paymentRow, 'EXPIRED_UNPAID')` 후 `{ status: 'FAILED', reason: 'EXPIRED_UNPAID' }` 반환(취소 호출 없음). 아니면 `{ status: 'PENDING' }`.
   - `p` 가 PAID/FAILED/CANCELLED 인 경우의 기존 `:52-87` 흐름(불일치 검사·취소·applyPaid)은 한 글자도 바꾸지 않는다.

## §4 새 파일 2개
### `src/server/billing/payments/reconcile.ts`
```ts
export type ReconcileSummary = { scanned: number; paid: number; failed: number; pending: number; skipped: number; errors: number; truncated: boolean };
export async function reconcilePendingPayments(): Promise<ReconcileSummary>
```
- 후보 조회(`getPool().query`, 파라미터 바인딩):
  `SELECT provider_payment_id, target_company_id, actor_member_id FROM app.payment_webhook_route WHERE provider = $1 AND created_at < now() - make_interval(mins => $2) AND created_at > now() - make_interval(days => $3) ORDER BY created_at ASC LIMIT $4`
  값은 `PAYMENT_PROVIDER`, `RECONCILE_MIN_AGE_MINUTES`, `RECONCILE_MAX_AGE_DAYS`, `RECONCILE_BATCH_LIMIT`(전부 schemas.ts 에서 import).
- 행마다 순서대로(병렬 금지) 웹훅 라우트와 같은 `withRequest(...)` 로 `confirmPayment` 호출. 결과 집계: `alreadyProcessed` 가 true 면 skipped, 아니면 status 가 PAID→paid, FAILED→failed, PENDING→pending.
- 한 행에서 예외가 나면 `errors += 1` 하고 다음 행으로 계속한다. 오류 원문·paymentId 는 응답에 넣지 않는다.
- `truncated = rows.length === RECONCILE_BATCH_LIMIT`, `scanned = rows.length`.

### `src/app/api/v2/cron/payment-reconcile/route.ts`
- `export async function POST(req: Request)`: `requireCronSecret(req)` → `reconcilePendingPayments()` → `Response.json(summary, { status: 200 })`.
- catch 는 `src/app/api/v2/cron/fx-collect/route.ts:45-53` 과 같은 모양. `ERROR_MESSAGES` 는 `CRON_NOT_CONFIGURED`, `UNAUTHORIZED` 두 개만. 그 밖은 `formatErrorResponse(500, 'INTERNAL', '처리 중 오류가 발생했습니다')`.

## §5 `tests/pg/w4_bs2_reconcile.test.ts` (새 파일, 셋업은 `tests/pg/w4_bs1_webhook.test.ts:1-56` 그대로 복사)
- 추가 셋업: `beforeAll` 에서 시험용 cron 키를 `crypto.randomUUID()` 로 만들어 변수 `cronKey` 에 두고 환경변수 CRON_SECRET 에 넣는다. 각 `beforeEach` 에서 관리자 client 로 `UPDATE app.payment_webhook_route SET created_at = now() - interval '30 days'` (앞 시험 행을 대사 창 밖으로 밀어 집계가 섞이지 않게).
- 헬퍼: `run()` = 라우트 POST 에 `new Request('http://localhost/api/v2/cron/payment-reconcile', { method:'POST', headers: { 'x-cron-secret': cronKey } })`. `age(pid, '20 minutes')` = 관리자 client 로 그 pid 의 route created_at 을 `now() - interval` 로 설정.
- 시험(이름·단언 그대로):
  1. `1. CRON_SECRET 없으면 500 CRON_NOT_CONFIGURED, 헤더 틀리면 401 UNAUTHORIZED, 포트원 조회 0` — `pMock.lookups.length === 0`. 끝나면 환경변수를 cronKey 로 되돌린다.
  2. `2. 웹훅 놓친 PENDING + 포트원 PAID → PAID, payment_paid 1건; 재실행해도 1건·추가 조회 0` — 첫 응답 `paid === 1`, payment status PAID, `outbox_event topic='payment_paid'` 그 결제 1건. 두 번째 run 뒤에도 1건, 두 번째 run 에서 그 pid 조회 횟수 0, 응답 `skipped === 1`.
  3. `3. 포트원 READY, 만료+24시간 이전 → PENDING 유지, 취소 0` — 응답 `pending === 1`.
  4. `4. 포트원 READY, expires_at 이 25시간 전 → FAILED(EXPIRED_UNPAID), invoice VOID, 취소 0` — 관리자 client 로 `expires_at = now() - interval '25 hours'`. `failure_reason === 'EXPIRED_UNPAID'`, `subscription_invoice.status === 'VOID'`, `pMock.cancels.length === 0`, outbox `payment_failed` 1건.
  5. `5. 포트원 404(결제창 미오픈): 유예 안이면 PENDING, 유예 뒤면 EXPIRED_UNPAID` — `pMock.payments` 에 넣지 않은 pid. 첫 run `pending === 1`·status PENDING·`errors === 0`. expires_at 을 25시간 전으로 바꾼 뒤 run → FAILED·EXPIRED_UNPAID·취소 0.
  6. `6. EXPIRED_UNPAID 로 닫힌 뒤 포트원 PAID → 취소 1회, FAILED 유지, payment_paid 0` — 시험 4 와 같은 방식으로 닫은 뒤 mock 상태를 PAID(정상 금액)로 바꾸고 run. `pMock.cancels` 에 그 pid 정확히 1번, status FAILED, 그 결제의 `payment_paid` 0건, invoice VOID 유지.
  7. `7. 8일 지난 행과 2분 된 행은 조회하지 않음` — `pMock.lookups` 에 두 pid 모두 없음, 응답 `scanned === 0`.
  8. `8. 한 건이 포트원 500 이어도 나머지는 처리` — 두 PENDING 중 하나는 `vi.mocked(safeFetch)` 를 감싸 그 pid GET 만 500 응답. 응답 `errors === 1`, `paid === 1`, 500 난 쪽 status PENDING.
  9. `9. verify: 포트원 404 면 200 {status:'PENDING'}` — `src/app/api/v2/billing/payments/verify/route.ts` POST, 응답 본문 `toEqual({ status: 'PENDING' })`.

## §6 완료 보고 — `REPORT_PGR52-RCN.md`
- 바꾼 파일과 줄 범위, §0 의 처음 실패 출력, verify 명령 출력 마지막 30줄.

## §7 금지 (이름으로)
- `tests/pg/w4_bs1_payment.test.ts`, `tests/pg/w4_bs1_webhook.test.ts`, `tests/pg/pgr2d_cron_auth.test.ts`, `tests/pg/fixtures/bs1_payment_fixture.ts` 수정 금지(단언·skip·타임아웃 전부).
- `src/server/billing/payments/effects.ts`, `src/app/api/v2/billing/payments/webhook/route.ts`, `src/app/api/v2/billing/payments/verify/route.ts`, `vercel.json`, `db/migrations/**` 수정 금지.
- 대사에서 포트원 재조회를 건너뛰고 DB 상태만으로 FAILED 처리 금지 — 반드시 `confirmPayment` 를 거친다.
- 포트원 404 가 아닌 오류(500·네트워크)를 `null` 로 삼켜 EXPIRED_UNPAID 로 닫기 금지 — 그 경우는 errors 로 세고 PENDING 유지.
- 늦은 결제를 PAID 로 되살리기 금지(이미 VOID 된 청구서·outbox 를 다시 쓰지 않는다). 취소만 한다. 기존 `src/server/billing/payments/confirm.ts:31` 의 PENDING 가드와 `confirm.ts:52` 이후 흐름은 그대로 둔다.
- 시험에서 `confirmPayment`·`reconcilePendingPayments` 를 `vi.mock` 으로 대체 금지. 목은 `safeFetch` 하나뿐이다.
- 행 처리를 `Promise.all` 로 병렬화 금지.
