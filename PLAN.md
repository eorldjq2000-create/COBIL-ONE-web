---
intent: "PGR53-RFD — B-S2 RFD. 운영자 전액 환불(포트원 취소 결과 3분류 + SECURITY DEFINER 쓰기 + 멈춘 환불 대사)을 v2 PG에 만든다."
risk: high
attempt: 1
owns:
  - db/migrations/0052_refund_operator.sql
  - src/server/billing/portone/client.ts
  - apps/admin/src/server/refunds.ts
  - apps/admin/src/server/refundReconcile.ts
  - apps/admin/src/app/api/v2/operator/refunds/route.ts
  - apps/admin/src/app/api/v2/cron/refund-reconcile/route.ts
  - tests/pg/w4_bs2_refund.test.ts
  - tests/pg/w4_bs2_refund_reconcile.test.ts
  - REPORT_PGR53-RFD.md
owns_source: "기존 파일 1개 수정(src/server/billing/portone/client.ts 에 새 함수 추가만), 새 파일 8개(마이그레이션 0052, admin 서버 2개, admin 라우트 2개, 시험 2개, 보고서)."
tests_checked: "client.ts 를 import 하는 곳은 src/server/billing/payments/confirm.ts:3 하나뿐이고(grep 확인) 기존 함수는 바뀌지 않는다. 그 경로의 시험 tests/pg/w4_bs1_payment.test.ts, tests/pg/w4_bs1_webhook.test.ts, tests/pg/w4_bs2_reconcile.test.ts 와 운영자 셋업 tests/pg/w4_ad_operator.test.ts, 모든 SECURITY DEFINER 함수를 검사하는 tests/pg/sec_hardening.test.ts, 새 FK 인덱스를 검사하는 tests/pg/fk_index.test.ts, 새 열을 검사하는 tests/pg/sensitive_columns_registry.test.ts 를 verify 에 넣었고 수정하지 않는다."
verify: npx tsc --noEmit -p . && npx tsc --noEmit -p apps/admin && npx vitest run -c vitest.pg.config.mts tests/pg/w4_bs2_refund.test.ts tests/pg/w4_bs2_refund_reconcile.test.ts tests/pg/w4_bs2_reconcile.test.ts tests/pg/w4_bs1_payment.test.ts tests/pg/w4_bs1_webhook.test.ts tests/pg/w4_ad_operator.test.ts tests/pg/fk_index.test.ts tests/pg/sec_hardening.test.ts tests/pg/sensitive_columns_registry.test.ts && node scripts/harness/line-guard.mjs && npm run lint
open:
  - none
---
# PGR53-RFD 운영자 전액 환불

## 확정 사실 (클로드 조사 끝 — 다시 조사하지 마라)
- `app.refund`는 `db/migrations/0001_init.sql:2805-2814`이다. status 기본값은 'PENDING'이고 CHECK가 없다. 유일 제약은 `unique(company_id, provider_refund_id)`이다.
- `app.payment.status` CHECK 값은 PENDING, PAID, FAILED, PARTIALLY_REFUNDED, REFUNDED이다(`0001_init.sql:2800`). 열은 subscription_invoice_id, provider_payment_id, amount_krw이다.
- `app.subscription_invoice`는 `0001_init.sql:2780`이고 status에 CHECK가 없다. VOID로 바꾸는 기존 예는 `src/server/billing/payments/effects.ts:85-90`이다.
- `app.subscription.status` CHECK 값에 CANCELLED가 있다(`0001_init.sql:2753`).
- outbox INSERT 형식은 `src/server/billing/payments/effects.ts`의 `app.outbox_event (id, company_id, topic, aggregate_type, aggregate_id, dedupe_key, payload)`이다. 유일 제약은 `unique(company_id, topic, dedupe_key)`이다.
- `app.record_operator_audit(p_operator_id, p_company_id, p_action, p_succeeded)`는 `db/migrations/0035_operator_audit.sql:31-58`이다. 실패해도 예외 없이 false만 돌려준다. action 형식은 `^[A-Z][A-Z0-9_]{0,79}$`이다.
- 운영자 ACTIVE 검사의 본보기는 `0035_operator_audit.sql:69`(`platform_operator WHERE id=… AND status='ACTIVE'`)이다.
- 운영자 라우트 형식의 본보기는 `apps/admin/src/app/api/v2/operator/context/route.ts:11-37`이다. 순서는 authenticateOperator → `getAdminPool().connect()` → BEGIN → 함수 호출 → COMMIT이고, catch에서 ROLLBACK한 뒤 `createErrorResponse`로 응답하며 noStore 헤더를 붙인다.
- cron 라우트 형식의 본보기는 `src/app/api/v2/cron/payment-reconcile/route.ts:1-24`이다. `apps/admin`에서는 '@/'가 apps/admin/src를 가리키므로 루트 코드는 상대경로로 import한다(본보기 `apps/admin/src/server/operatorAuth.ts`).
- `src/server/billing/portone/client.ts:50-65`의 `cancelPortOnePayment`는 타임아웃, 5xx, 4xx를 전부 502 하나로 묶는다. 호출부는 `src/server/billing/payments/confirm.ts`에 2곳 있다. **이 함수는 바꾸지 않는다.**
- 시험 목은 `tests/pg/fixtures/bs1_payment_fixture.ts:69`의 portoneMock()이다. 취소에 200으로 응답하면 본문은 `{cancellation:{status:'SUCCEEDED'}}`이다. 타임아웃이나 다른 응답 본문은 지원하지 않는다. 연결 방식은 `tests/pg/w4_bs1_payment.test.ts:13,41-42`를 본다.
- 운영자 시험 셋업의 본보기는 `tests/pg/w4_ad_operator.test.ts:1-75`이다. cobil_admin LOGIN, setAdminPool, seedPlatformOperators, TOTP 단계, createTestToken이 다 들어 있다. PAID 결제는 `w4_bs1_payment.test.ts` 방식으로 만든다. 순서는 prepare → `pMock.payments.set(...PAID)` → verifyPOST이다.
- `tests/pg/sec_hardening.test.ts:51-75`는 app 스키마의 모든 SECURITY DEFINER 함수에 대해 두 가지를 검사한다. PUBLIC 실행이 막혀 있어야 하고, search_path가 고정돼 있어야 한다.
- 마지막 마이그레이션은 0051이다. 등록부 파일은 없고 readdir 순서로 적용한다.

## §0 할 일 1번: 실패하는 시험부터 쓴다
`tests/pg/w4_bs2_refund.test.ts`와 `tests/pg/w4_bs2_refund_reconcile.test.ts`를 먼저 쓴다. 0052가 없을 때 실패하는지 확인한 다음 구현한다. 각 파일은 200줄 이하로 쓴다.

공통 규칙:
- `vi.mock('@/server/outbound', …safeFetch: vi.fn())`로 포트원 호출을 막는다.
- 경우별 응답은 시험 파일 안에서 `vi.mocked(safeFetch).mockImplementation`으로 감싸서 만든다.
- `bs1_payment_fixture.ts`는 고치지 마라.

**w4_bs2_refund.test.ts** — 대상은 POST `apps/admin/src/app/api/v2/operator/refunds/route.ts`, body는 `{paymentId, reason}`이다.

| 이름 | 준비 | 단언 |
|---|---|---|
| R1 정상 | PAID 결제 하나. 취소 응답은 200 `{cancellation:{status:'SUCCEEDED', id:'cx_1'}}` | 응답 200, 본문 status 'COMPLETED'.<br>refund 1행: status COMPLETED, amount_krw는 payment.amount_krw와 같음, provider_refund_id='cx_1', requested_by=운영자 id.<br>payment REFUNDED, invoice VOID, subscription CANCELLED.<br>outbox `payment_refunded` 1행(dedupe `payment_refunded:<refund_id>`).<br>operator_audit에 action 'REFUND_REQUEST' 1행 |
| R2 중복 | R1 직후 같은 paymentId로 다시 요청 | 409 `PAYMENT_NOT_REFUNDABLE`(이미 REFUNDED). refund 행 수와 취소 호출 수 그대로 |
| R3 진행 중 중복 | refund가 PG_REQUESTED로 남은 결제(R6 상태)에 다시 요청 | 409 `REFUND_IN_PROGRESS`. refund 행 수 그대로, 취소 호출 추가 0회 |
| R4 PAID 아님 | PENDING 결제 | 409 `PAYMENT_NOT_REFUNDABLE`. refund 0행, 취소 호출 0회, operator_audit 추가 0행 |
| R5 거절 | 취소 응답 400 `{type:'PAYMENT_NOT_PAID'}` | 409 `REFUND_REJECTED`.<br>refund FAILED 1행, failure_reason 'PAYMENT_NOT_PAID'.<br>payment PAID 그대로, subscription 상태 그대로, outbox `payment_refunded` 0행 |
| R6 타임아웃 | safeFetch가 취소 POST에서 throw | 202, 본문 status 'PG_REQUESTED'. refund PG_REQUESTED 1행, **FAILED 0행**. payment PAID 그대로 |
| R7 5xx | 취소 응답 503 | R6과 같음 |
| R8 이미 취소됨 | 취소 응답 409 `{type:'PAYMENT_ALREADY_CANCELLED'}` | R6과 같음(PG_REQUESTED, FAILED 0행) |
| R9 결과 REQUESTED | 취소 응답 200 `{cancellation:{status:'REQUESTED'}}` | R6과 같음 |
| R10 결제 없음 | 존재하지 않는 uuid | 404 `PAYMENT_NOT_FOUND`. refund 0행, 취소 호출 0회 |
| R11 SUSPENDED 운영자 | 운영자 status를 SUSPENDED로 바꾼 뒤 요청 | 403. refund 0행, 취소 호출 0회 |
| R12 aal1 | `createTestToken(…,{aal:'aal1'})` | 403. refund 0행, 취소 호출 0회 |
| R13 잘못된 body | paymentId가 uuid 아님 / reason이 빈 문자열 / reason 201자 / 알 수 없는 키 | 경우마다 400 `INVALID_REQUEST`. refund 0행 |
| R14 앱 역할 차단 | cobil_app으로 접속해 `app.operator_refund_begin`, `app.operator_refund_finish`, `app.operator_refund_stuck`를 각각 SELECT | 경우마다 permission denied(42501) |

**w4_bs2_refund_reconcile.test.ts** — 대상은 `apps/admin/src/server/refundReconcile.ts`의 `reconcileStuckRefunds({minAgeMinutes, now})`와 cron 라우트다.

| 이름 | 준비 | 단언 |
|---|---|---|
| C1 완료 처리 | R6 상태에서 refund.created_at을 15분 전으로 바꾼다. 목 GET은 status 'CANCELLED' | 결과 completed 1. R1의 효과(REFUNDED·VOID·CANCELLED·outbox 1행)가 생긴다. 다시 돌려도 효과 추가 0행 |
| C2 24시간 PAID | created_at 25시간 전, GET 'PAID' | refund FAILED, failure_reason 'NOT_CANCELLED_24H'. payment PAID 그대로 |
| C3 아직 이른 PAID | created_at 15분 전, GET 'PAID' | refund PG_REQUESTED 그대로, 변경 0 |
| C4 애매한 상태 | GET 'PARTIAL_CANCELLED' | refund PG_REQUESTED 그대로, outbox `refund_stuck` 1행. 다시 돌려도 1행 그대로 |
| C5 조회 실패 | GET throw, created_at 25시간 전 | refund PG_REQUESTED 그대로, outbox `refund_stuck` 1행 |
| C6 대상 아님 | created_at 5분 전 | GET 호출 0회 |
| C7 begin 뒤 운영자 정지 | R6 상태에서 운영자를 SUSPENDED로 바꾼 뒤 C1처럼 돌린다 | COMPLETED로 끝난다(finish에는 운영자 검사가 없다) |
| C8 cron 라우트 | `apps/admin/src/app/api/v2/cron/refund-reconcile/route.ts` POST | 비밀값 없으면 401 `UNAUTHORIZED`, GET 호출 0회. 비밀값 맞으면 200과 요약 JSON(checked, completed, failed, stuck) |

## §1 `db/migrations/0052_refund_operator.sql`
1. `ALTER TABLE app.refund ADD CONSTRAINT refund_status_check CHECK (status IN ('PENDING','PG_REQUESTED','COMPLETED','FAILED'));`
2. 열 추가:
   - `requested_by uuid REFERENCES app.platform_operator(id)` + `CREATE INDEX refund_requested_by_idx ON app.refund(requested_by)` (인덱스는 fk_index 시험 때문에 필요)
   - `completed_at timestamptz`
   - `failure_reason text CHECK (failure_reason IS NULL OR length(failure_reason) <= 200)`
3. `CREATE UNIQUE INDEX refund_active_per_payment ON app.refund(company_id, payment_id) WHERE status IN ('PENDING','PG_REQUESTED','COMPLETED');`
4. `app.operator_refund_begin(p_operator_id uuid, p_payment_id uuid, p_reason text) RETURNS jsonb` — `LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp`. 아래 순서대로 처리한다.
   - 운영자가 ACTIVE가 아니면 `RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='OPERATOR_INACTIVE'`.
   - p_reason이 NULL이거나 btrim 결과가 빈 문자열이거나 200자를 넘으면 `INVALID_REQUEST`.
   - `SELECT … FROM app.payment WHERE id = p_payment_id FOR UPDATE`. 0행이면 `PAYMENT_NOT_FOUND`. company_id, amount_krw, provider_payment_id는 **잠근 payment 행에서만** 읽는다.
   - 같은 결제에 status가 PENDING 또는 PG_REQUESTED인 refund가 있으면 `REFUND_IN_PROGRESS`.
   - payment.status가 'PAID'가 아니면 `PAYMENT_NOT_REFUNDABLE`. 진행 중 refund 검사보다 뒤에 둔다.
   - refund INSERT: id gen_random_uuid(), company_id, payment_id, amount_krw=payment.amount_krw, reason=btrim(p_reason), status 'PG_REQUESTED', requested_by=p_operator_id.
   - `IF NOT app.record_operator_audit(p_operator_id, v_company_id, 'REFUND_REQUEST', true) THEN RAISE … 'AUDIT_UNAVAILABLE'`.
   - `jsonb_build_object('refundId', id, 'providerPaymentId', provider_payment_id, 'companyId', company_id)`를 돌려준다.
5. `app.operator_refund_finish(p_refund_id uuid, p_outcome text, p_provider_refund_id text, p_failure_reason text) RETURNS text` — SECURITY DEFINER, search_path는 같다.
   - p_outcome이 'SUCCEEDED', 'REJECTED', 'STUCK' 중 하나가 아니면 RAISE `INVALID_REQUEST`.
   - `SELECT … FROM app.refund WHERE id = p_refund_id FOR UPDATE`. 0행이거나 status가 'PG_REQUESTED'가 아니면 효과 없이 `RETURN 'NOOP'`.
   - **운영자 검사와 감사 호출을 넣지 마라.**
   - SUCCEEDED면 아래를 하고 `RETURN 'COMPLETED'`:
     - refund: status 'COMPLETED', provider_refund_id, completed_at=clock_timestamp()
     - payment: `UPDATE … SET status='REFUNDED' WHERE id=… AND status='PAID'`
     - 해당 subscription_invoice를 'VOID'로
     - 그 invoice의 subscription을 'CANCELLED'로
     - outbox INSERT: topic 'payment_refunded', aggregate_type 'payment', aggregate_id=payment_id, dedupe_key='payment_refunded:'||refund_id, payload `{refundId, paymentId, amountKrw}`, `ON CONFLICT DO NOTHING`
   - REJECTED면 refund status를 'FAILED'로, failure_reason을 left(coalesce(p_failure_reason,'REJECTED'),200)로 바꾸고 `RETURN 'FAILED'`. payment는 건드리지 않는다.
   - STUCK면 refund는 그대로 둔다. outbox에 topic 'refund_stuck', dedupe_key='refund_stuck:'||refund_id, payload `{refundId, paymentId, reason:p_failure_reason}`를 `ON CONFLICT DO NOTHING`으로 넣고 `RETURN 'STUCK'`.
6. `app.operator_refund_stuck(p_min_age interval, p_limit int) RETURNS TABLE(refund_id uuid, provider_payment_id text, created_at timestamptz)` — SECURITY DEFINER, `LANGUAGE sql STABLE`.
   - 조건: status='PG_REQUESTED' AND created_at <= clock_timestamp() - p_min_age
   - created_at 순으로 정렬하고 `LIMIT least(p_limit, 100)`.
7. 함수 3개 모두 `REVOKE ALL ON FUNCTION … FROM PUBLIC;` 다음에 `GRANT EXECUTE ON FUNCTION … TO cobil_admin;`. cobil_app에는 GRANT하지 않는다.

## §2 `src/server/billing/portone/client.ts` — 새 함수만 추가
기존 `cancelPortOnePayment`(`:50-65`)는 한 글자도 바꾸지 않는다. 그 아래에 다음을 추가한다.

```ts
export type PortOneCancelResult =
  | { kind: 'SUCCEEDED'; cancellationId: string | null }
  | { kind: 'REJECTED'; code: string }
  | { kind: 'UNKNOWN'; code: string };
export async function cancelPortOnePaymentResult(paymentId: string, reason: string): Promise<PortOneCancelResult>
```

분류는 아래 표 그대로 한다. 표에 없는 경우는 UNKNOWN이다.

| 입력 | 결과 |
|---|---|
| safeFetch throw | UNKNOWN, code 'TIMEOUT_OR_NETWORK' |
| status ≥ 500 | UNKNOWN, code 'PG_5XX' |
| status 409 | UNKNOWN, code = 본문 type (없거나 파싱 실패면 'CONFLICT') |
| 그 밖의 4xx | REJECTED, code = 본문 type (없거나 파싱 실패면 'HTTP_<status>') |
| 200인데 본문 파싱 실패 | UNKNOWN, code 'BAD_BODY' |
| 200, cancellation.status 'SUCCEEDED' | SUCCEEDED, cancellationId = cancellation.id ?? null |
| 200, cancellation.status 'FAILED' | REJECTED, code 'CANCELLATION_FAILED' |
| 200, 그 밖의 값(REQUESTED 등) | UNKNOWN, code 'CANCELLATION_'+값 |

getAuthHeader()가 던지는 503 `PORTONE_NOT_CONFIGURED`는 잡지 말고 그대로 던진다.

## §3 `apps/admin/src/server/refunds.ts`
`export async function requestRefund(session, paymentId, reason)`는 아래 순서로 처리한다.

1. **tx1**: `getAdminPool().connect()` → BEGIN → `SELECT app.operator_refund_begin($1,$2,$3)`(operatorId, paymentId, reason) → COMMIT.
   - P0001 MESSAGE는 OperatorError로 바꾼다.

     | MESSAGE | 응답 |
     |---|---|
     | OPERATOR_INACTIVE | 403 |
     | PAYMENT_NOT_FOUND | 404 |
     | REFUND_IN_PROGRESS | 409 |
     | PAYMENT_NOT_REFUNDABLE | 409 |
     | INVALID_REQUEST | 400 |
     | AUDIT_UNAVAILABLE | 503 |

   - 유일 위반 23505는 409 `REFUND_IN_PROGRESS`로 바꾼다.
2. **트랜잭션 밖에서** `cancelPortOnePaymentResult(providerPaymentId, reason)`를 부른다. client.ts는 상대경로로 import한다.
3. **tx2**: 결과에 따라 처리한다.

   | 결과 | finish 호출 | 응답 |
   |---|---|---|
   | SUCCEEDED | `finish(refundId,'SUCCEEDED',cancellationId,null)` | 200 `{refundId, status:'COMPLETED'}` |
   | REJECTED | `finish(…,'REJECTED',null,code)` | 409 `REFUND_REJECTED` |
   | UNKNOWN | 부르지 않는다 | 202 `{refundId, status:'PG_REQUESTED'}` |

4. tx2가 실패하면 202 PG_REQUESTED로 응답한다. 마무리는 대사가 한다.

## §4 `apps/admin/src/app/api/v2/operator/refunds/route.ts`
- 형식은 context/route.ts 본보기와 같다: `runtime='nodejs'`, `dynamic='force-dynamic'`, noStore, createErrorResponse.
- authenticateOperator(req)를 body 검사보다 먼저 부른다.
- body는 zod `.strict()`로 `{paymentId: uuid, reason: string 1~200자, trim 뒤 비어 있으면 안 됨}`인지 검사한다. 실패하면 400 `INVALID_REQUEST`.

## §5 대사
**`apps/admin/src/server/refundReconcile.ts`의 `reconcileStuckRefunds({minAgeMinutes=10, now})`**
- `operator_refund_stuck(minAgeMinutes분, 50)` 목록을 하나씩 순서대로 처리한다. 건마다 `getPortOnePayment(provider_payment_id)`를 부른다.

  | 조회 결과 | 처리 |
  |---|---|
  | 'CANCELLED' | `finish(id,'SUCCEEDED',null,null)` |
  | 'PAID'이고 created_at ≤ now−24h | `finish(id,'REJECTED',null,'NOT_CANCELLED_24H')` |
  | 'PAID'이고 24시간 안 | 아무것도 하지 않는다 |
  | 그 밖의 status | `finish(id,'STUCK',null,'PG_STATUS_'+status)` |
  | 조회 throw이고 24시간 넘음 | `finish(id,'STUCK',null,'LOOKUP_FAILED')` |
  | 조회 throw이고 24시간 안 | 아무것도 하지 않는다 |

- `{checked, completed, failed, stuck}`를 돌려준다.
- 한 건이 실패해도 다음 건으로 넘어간다.

**`apps/admin/src/app/api/v2/cron/refund-reconcile/route.ts`**
- `src/app/api/v2/cron/payment-reconcile/route.ts:1-24` 형식을 그대로 따른다. requireCronSecret는 상대경로로 import한다.

## §6 보고서
`REPORT_PGR53-RFD.md`에 아래를 적는다.
- 바뀐 파일과 줄 수
- verify 각 단계 결과
- 시험 이름별 PASS 목록
- 남은 막음 표(없으면 '없음')

## §7 금지 (파일:줄)
- `src/server/billing/portone/client.ts:50-65`의 기존 cancelPortOnePayment를 고치지 마라. 오류 분류를 새 함수와 공유하도록 바꾸는 것도 안 된다. confirm.ts 호출부 2곳이 깨진다.
- `tests/pg/fixtures/bs1_payment_fixture.ts:69-130`을 고치지 마라. 경우별 목은 시험 파일 안에서 만든다.
- `db/migrations/0001_init.sql`부터 0051까지 기존 마이그레이션을 고치지 마라. 변경은 0052 한 파일에만 한다.
- 함수를 cobil_app에 GRANT하지 마라. `0035_operator_audit.sql:73` 방식을 따라 하면 안 된다.
- 타임아웃, 5xx, 409, 결과 REQUESTED를 FAILED로 바꾸지 마라. 돈이 실제로 나갔는데 FAILED로 남는다(R6~R9와 C1이 막는다).
- 환불 금액을 요청 body에서 받지 마라. payment.amount_krw만 쓴다.
- finish에 운영자 ACTIVE 검사를 넣지 마라(C7이 막는다).
- 포트원 호출을 tx1이나 tx2 안에서 하지 마라.
- 단언을 지우거나 완화하지 마라(toBe→toBeDefined, skip 포함). 시험이 이 경로를 안 타게 바꾸지도 마라. 줄 수가 넘치면 새 시험 파일로 나눈다.
- `apps/admin`에서 루트 src를 '@/'로 import하지 마라.
- push, 배포, 커밋을 하지 마라. 커밋은 클로드가 검수한 뒤 한다.
