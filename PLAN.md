---
intent: "PGR83-APPLYPAID: 결제 확정(confirmPayment) 때 견적 스냅샷의 쿠폰을 사용 기록(redeemCoupon)하고, 실패하면 위변조와 같은 길(포트원 취소 → applyFailed)로 결제를 실패시킨다. 결제가 성공하면 추가 좌석(maxStaff 한도)과 부가 옵션(addon_hometax·addon_bank)을 app.entitlement 행으로 개통한다"
risk: high
base: "db59c2dc"
owns:
  - src/server/billing/payments/paidExtras.ts
  - src/server/billing/payments/paidExtras.test.ts
  - src/server/billing/payments/confirm.ts
  - src/server/billing/payments/effects.ts
  - tests/pg/pgr83_paid_extras.test.ts
  - REPORT_PGR83-APPLYPAID.md
owns_source: "클로드 조사(rebuild/pgr35-all db59c2dc). 바뀌는 기존 파일은 payments/confirm.ts(:109 과 :111 사이 한 줄)와 payments/effects.ts(:97 앞 호출 한 줄, 스냅샷 형 확장) 둘이고 나머지는 새 파일이다. confirmPayment·applyPaid 호출부를 덮는 시험은 tests_checked 의 grep 결과이며 verify 에 넣었다."
tests_checked:
  - "grep -rln \"payments/confirm\\|payments/effects\\|confirmPayment\\|applyPaid\" src tests → w4_bs1_payment·w4_bs1_webhook·w4_bs2_reconcile·w4_bs2_autopay_renewal·pgr79_supersede·pgr70_token_paid·pgr65a_module_purchase 는 verify 에 넣어 그대로 통과해야 한다(수정 금지)"
verify: npx tsc --noEmit -p . && npm run typecheck:strict && npx vitest run src/server/billing/payments && npx vitest run -c vitest.pg.config.mts tests/pg/pgr83_paid_extras.test.ts tests/pg/pgr82_quote_extended.test.ts tests/pg/pgr81_coupon_store.test.ts tests/pg/w4_bs1_payment.test.ts tests/pg/w4_bs1_webhook.test.ts tests/pg/w4_bs2_reconcile.test.ts tests/pg/w4_bs2_autopay_renewal.test.ts tests/pg/pgr79_supersede.test.ts tests/pg/pgr70_token_paid.test.ts tests/pg/pgr65a_module_purchase.test.ts tests/pg/sec_hardening.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && node scripts/harness/firebase-ratchet.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR83-APPLYPAID — 결제 확정 때 쿠폰 사용 기록, 좌석·부가 옵션 개통

## 확정 사실 (클로드 조사, 추측 아님)

- 결제 확정의 단일 진입점은 `confirmPayment`(src/server/billing/payments/confirm.ts:24-28)다. verify 라우트, 웹훅(webhook/route.ts:44-60), 대사(reconcile.ts:57), 자동갱신(autopay/renewal.ts:122) 모두 `withRequest`(begin_request 로 회사 컨텍스트 설정) 안에서 이 함수를 부른다. 그래서 여기 한 곳만 고치면 네 경로가 다 같다.
- confirm.ts:29-36 은 payment 행을 `FOR UPDATE` 로 잠근다. :92 `let mismatchReason: string | null = null;`, :93-109 스토어·통화·금액·만료 검사, :111-115 `mismatchReason` 이 있으면 `await cancelPortOnePayment(providerPaymentId, mismatchReason)` → `await applyFailed(client, paymentRow, mismatchReason)` → `return { status: 'FAILED', reason: mismatchReason }`, :117 `await applyPaid(client, paymentRow, p.paidAt!)`, :118 `return { status: 'PAID' }`.
- `cancelPortOnePayment`(portone/client.ts:50)는 실패하면 `HttpError(502, 'PORTONE_CANCEL_FAILED')` 를 던진다. 그러면 tx 전체가 ROLLBACK 되고 payment 는 PENDING 으로 남는다(시험 w4_bs1_payment.test.ts:144-152 가 고정). 쿠폰 실패도 이 길을 그대로 탄다.
- `PaymentRow`(effects.ts:5-24)의 `quote_snapshot` 타입(:12-22)에는 kind·quantity·totalKrw·planVersionId·startsOn·endsOn·modules·prorate·recurringTotalKrw 만 있다. PGR82 가 스냅샷(prepare.ts 가 QuoteOutput 전체를 저장)에 `listAmountKrw`·`discountKrw`·`couponCode`·`couponId`·`addons`·`extraSeats` 를 값이 있을 때만 싣는다. `amountKrw` 는 할인 뒤·세전 금액, `listAmountKrw` 는 할인 전·세전 금액, `amountKrw = listAmountKrw - discountKrw` 다.
- `applyPaid`(effects.ts:26-112): :28-36 payment PENDING→PAID(1회만 실행 보장), :38-41 TOKEN 이면 `applyTokenPaid` 후 return, :44-52 청구서 ISSUED→PAID, :55-88 구독 갱신, :89 `const subscriptionId: string = subRes.rows[0].id;`, :91-96 모듈이 있으면 `app.apply_module_purchase`, :97 `set_company_modules_access`, :100-111 outbox `payment_paid`.
- PGR81 `redeemCoupon(db, { couponId, invoiceId, paymentId, discountKrw, originalKrw, finalKrw })`(src/server/billing/coupons/couponStore.ts)은 실패를 throw 하지 않고 `{ ok: false, error }` 로 돌려준다(에러 코드: COUPON_AMOUNT_INVALID·INVOICE_NOT_FOUND·COUPON_NOT_FOUND·COUPON_INACTIVE·COUPON_NOT_STARTED·COUPON_EXPIRED·COUPON_MAX_REDEMPTIONS_REACHED·COUPON_COMPANY_LIMIT_REACHED·COUPON_FIRST_PAYMENT_ONLY·CONTEXT_REQUIRED). 같은 청구서로 다시 부르면 `{ ok: true, alreadyRedeemed: true }`. FIRST 쿠폰 검사는 인자로 받은 지금 결제(paymentId)를 세지 않는다.
- 좌석 한도 읽기: seats.ts:55-72 는 `app.entitlement` 의 `feature_code='maxStaff'` 중 지금 유효한 행을 `ORDER BY valid_from DESC LIMIT 1` 로 고르고, 없으면 plan features `maxStaff` 로 폴백한다. profile.ts:44-60 도 가장 최근 valid_from 행이 이긴다. 가입 때 bootstrap.ts:60-67 이 무기한(valid_to NULL) 행을 넣는다. 그래서 결제 기간 끝(valid_to)이 있는 새 행을 넣으면 그 기간 동안만 한도가 늘고, 끝나면 무기한 행으로 돌아간다.
- `app.entitlement`(0001_init.sql:2759-2768): 열 subscription_id·feature_code·limit_value numeric(20,4)·valid_from·valid_to, 유일 (company_id, subscription_id, feature_code, valid_from), FORCE RLS(회사 컨텍스트 필요). bootstrap 처럼 일반 `client.query` INSERT 로 넣을 수 있다.
- `app.apply_module_purchase` 는 addon_* 코드를 22023 INVALID_MODULE_ID 로 거부하고(0060_module_purchase.sql), 자기 매핑 밖 entitlement 는 건드리지 않는다. 그래서 부가 옵션은 모듈 목록에 넣지 말고 entitlement 를 직접 넣는다. profile.ts:61-66 이 `addon_*` entitlement 를 `modules['addon_x']` 로 읽는다.
- 모듈 기간 끝 변환은 apply_module_purchase 와 같은 `(($1::date + 1)::timestamp at time zone 'Asia/Seoul')`(endsOn 다음날 00:00 KST)을 쓴다.
- 줄 수: effects.ts 146, confirm.ts 119(한도 200).
- profile.ts:61-66 은 addon_* entitlement 의 활성 여부·만료일만 읽고 `limit_value`(은행 계좌 수)는 읽지 않는다. 수량은 entitlement 행에만 남는다(화면 반영은 PGR88 범위).
- 부가 옵션 접근 검사 `src/lib/addons/addonGate.ts` 는 아직 Firestore 기반이라 이번 entitlement 를 보지 않는다(이번 범위 밖, 보고서 남은 막음 표에 적는다).

## 할 일

### §0 실패하는 시험 먼저

1. `src/server/billing/payments/paidExtras.test.ts`(단위, PG 없음, `client.query` 를 vi.fn 으로) 를 만든다:
   - U1 `'couponId 가 없으면 redeemSnapshotCoupon 은 null, 쿼리 0번'`
   - U2 `'couponId 가 있으면 coupon_redeem 을 listAmountKrw·discountKrw·amountKrw 와 payment id 로 부른다'` — `client.query` 첫 호출 인자 배열이 `[couponId, invoiceId, paymentId, '10000', '100000', '90000']`
   - U3 `'coupon_redeem 이 ok:false 면 그 error 코드를 돌려준다'` — 반환 `'COUPON_MAX_REDEMPTIONS_REACHED'`
   - U4 `'extraSeats·addons 가 없으면 applyPaidEntitlements 는 쿼리 0번'`
2. `tests/pg/pgr83_paid_extras.test.ts` 를 만든다. 준비부는 tests/pg/w4_bs1_payment.test.ts:1-49 를 그대로 따른다(`vi.mock('@/server/outbound', ...)`, `TEST_ENV`, `initTestDb('pgr83_paid')`, `seedBillingForCompany`, `grantPayment` A·B, `portoneMock`, bs1_payment_fixture.ts 의 `makeReq`, `prep`·`ver` 도우미). 추가로 beforeAll 에서 adminClient 로 `INSERT INTO app.platform_setting (setting_key, value) VALUES ('billing.checkout_extended', 'true'::jsonb), ('billing.extra_seat_price', '5000'::jsonb) ON CONFLICT (setting_key) DO UPDATE SET value = excluded.value` 를 넣는다. 쿠폰은 tests/pg/pgr81_coupon_store.test.ts 와 같은 `INSERT INTO app.platform_coupon` 으로 넣는다. 포트원 결제는 w4_bs1_payment.test.ts 6번과 같이 `pMock.payments.set(paymentId, { id, status: 'PAID', storeId: 'store-test', amount: { total: Number(prepare 응답의 금액) }, currency: 'KRW', paidAt: new Date().toISOString() })` 로 만든다. 시험은 아래 순서대로 둔다(P1 이 회사 A 의 첫 PAID 결제여야 한다):

| 시험 이름 | 입력 | 기대 |
|---|---|---|
| P1 `'첫 결제 쿠폰(FIRST, 정액 10000)은 확정 때 사용 기록 1행, 횟수 1'` | FIRST 정액 10000 쿠폰 `FIRST10K` → 회사 A `prep({ ...QUOTE_INPUT, couponCode: 'first10k' })` → PAID 설정 → verify | 200 `{ status: 'PAID' }`; `app.coupon_redemption` 회사 A 1행: `payment_id`=그 결제 id, `discount_applied_krw=10000`, `original_amount_krw=100000`, `final_amount_krw=90000`, `status='ACTIVE'`; 쿠폰 `current_uses=1`; outbox `payment_paid` 그 결제 1건 |
| P2 `'같은 결제를 다시 verify 하면 기록이 늘지 않는다'` | P1 결제 id 로 verify 다시 | `{ status: 'PAID', alreadyProcessed: true }`; 기록 1행 그대로, `current_uses=1` |
| P3 `'준비와 확정 사이에 총 한도가 차면 결제 실패·포트원 취소'` | RECURRING 정액 5000 `max_uses 1` 쿠폰 `ONE5K` → 회사 A 준비 → adminClient `UPDATE app.platform_coupon SET current_uses=1 WHERE code='ONE5K'` → PAID 설정 → verify | 200 `{ status: 'FAILED', reason: 'COUPON_MAX_REDEMPTIONS_REACHED' }`; `pMock.cancels` toEqual `[paymentId]`; payment `status='FAILED'`, `failure_reason='COUPON_MAX_REDEMPTIONS_REACHED'`; 그 청구서 `status='VOID'`; 그 쿠폰 기록 0행; 그 결제의 outbox `payment_paid` 0건 |
| P4 `'준비 뒤 쿠폰이 꺼지면 COUPON_INACTIVE 로 실패·취소'` | RECURRING 정액 5000 `OFF5K` → 준비 → `UPDATE ... SET status='DISABLED'` → PAID → verify | `{ status: 'FAILED', reason: 'COUPON_INACTIVE' }`; cancels `[paymentId]`; 기록 0행 |
| P5 `'쿠폰 실패 때 포트원 취소가 실패하면 502, 결제는 PENDING, 기록 0'` | `OFF5K2`(P4 와 같은 방식) → 준비 → DISABLED → PAID → `pMock.cancelStatus = 500` → verify | 502, `error.code='PORTONE_CANCEL_FAILED'`; payment `status='PENDING'`; 기록 0행 |
| P6 `'첫 결제 쿠폰인데 준비 뒤 다른 결제가 PAID 되면 COUPON_FIRST_PAYMENT_ONLY'` | 회사 B 에 `seedBillingForCompany(client, companyBId)` → FIRST 정액 10000 `BFIRST` → 회사 B 준비(쿠폰) → adminClient 로 회사 B 에 `status='PAID'` payment 1행을 직접 INSERT(PGR81 tests/pg/pgr81_coupon_store.test.ts:83 의 `INSERT INTO app.payment (id, company_id, subscription_invoice_id, provider, provider_payment_id, amount_krw, paid_at, status)` 를 따르고, 청구서는 같은 파일의 청구서 INSERT 로 따로 만든다) → PAID 설정 → verify(회사 B 토큰) | `{ status: 'FAILED', reason: 'COUPON_FIRST_PAYMENT_ONLY' }`; cancels `[paymentId]`; 기록 0행 |
| P7 `'웹훅 경로도 쿠폰을 기록한다'` | RECURRING 정액 5000 `HOOK5K` → 회사 A 준비 → PAID → w4_bs1_webhook.test.ts:40-60 과 같은 서명 웹훅(`signWebhook`) 으로 `webhookPOST` | 200; 그 결제 `status='PAID'`; 그 쿠폰 기록 1행 |
| P8 `'추가 좌석 3 은 maxStaff 13 entitlement 를 기간 끝까지 만든다'` | 회사 A 준비 `{ ...QUOTE_INPUT, extraSeats: 3, seats: 13 }` → PAID → verify | `{ status: 'PAID' }`; 회사 A `app.entitlement` 에서 `feature_code='maxStaff' AND valid_to IS NOT NULL` 최신 1행: `limit_value::int=13`, `valid_to = '2027-01-01 00:00:00+09'::timestamptz`; 그 행의 `subscription_id` = 회사 A 구독 id |
| P9 `'부가 옵션은 addon_hometax 1, addon_bank 2 entitlement 를 만든다'` | 준비 `{ ...QUOTE_INPUT, addons: { addon_hometax: 1, addon_bank: 2 } }` → PAID → verify | 이번 결제 뒤 새로 생긴 회사 A entitlement 중 `feature_code IN ('addon_hometax','addon_bank')` 를 `SELECT feature_code, limit_value::int AS limit ... ORDER BY feature_code` 로: `[{ feature_code: 'addon_bank', limit: 2 }, { feature_code: 'addon_hometax', limit: 1 }]`(toEqual), 두 행 `valid_to = '2027-01-01 00:00:00+09'` |
| P10 `'새 필드 없는 결제는 entitlement·쿠폰 기록이 늘지 않는다'` | 준비 `QUOTE_INPUT` → PAID → verify | `{ status: 'PAID' }`; 회사 A `count(*) FROM app.entitlement` 와 `count(*) FROM app.coupon_redemption` 이 verify 전과 같음 |

§1~§3 전에 두 시험을 돌려 실패를 보고서에 적는다.

### §1 `src/server/billing/payments/paidExtras.ts` 새 파일

```ts
import type { PoolClient } from 'pg';
import { redeemCoupon } from '@/server/billing/coupons/couponStore';
import type { PaymentRow } from './effects';

// 쿠폰이 없거나 기록 성공(재기록 포함)이면 null, 실패면 실패 사유(에러 코드)
export async function redeemSnapshotCoupon(client: PoolClient, row: PaymentRow): Promise<string | null>
// 추가 좌석·부가 옵션 entitlement 개통. 둘 다 없으면 쿼리 0번
export async function applyPaidEntitlements(client: PoolClient, row: PaymentRow, subscriptionId: string): Promise<void>
```

1. `redeemSnapshotCoupon`: `const s = row.quote_snapshot;` `s.couponId` 가 없으면 `return null`. `row.subscription_invoice_id` 가 null 이면 `return 'INVOICE_NOT_FOUND'`. 그 밖에는 `redeemCoupon(client, { couponId: s.couponId, invoiceId: row.subscription_invoice_id, paymentId: row.id, discountKrw: Number(s.discountKrw), originalKrw: Number(s.listAmountKrw), finalKrw: Number(s.amountKrw) })` → `r.ok ? null : r.error`.
2. `applyPaidEntitlements`: `const s = row.quote_snapshot;` `s.endsOn` 이 없으면 바로 return(구독 견적은 항상 endsOn 이 있다 — 돈을 받은 뒤라 throw 금지).
   - `s.extraSeats` 가 1 이상이고 `s.planVersionId` 가 있으면 `SELECT (features->>'maxStaff')::int AS max_staff FROM app.plan_version WHERE id = $1 AND company_id = $2` (`s.planVersionId`, `row.company_id`). 행이 없거나 `max_staff` 가 null 이면 좌석 행은 넣지 않는다(PGR82 견적이 이 경우를 400 으로 막는다 — 돈을 받은 뒤 throw 하면 결제가 PENDING 에 갇히므로 throw 금지). 아니면 entitlement 1행: `feature_code='maxStaff'`, `limit_value = Number(max_staff) + Number(s.extraSeats)`(문자열 이어붙이기 방지).
   - `s.addons` 의 키 중 `addon_hometax`·`addon_bank` 만, 값이 1 이상인 것마다 entitlement 1행: `feature_code` = 키, `limit_value` = 값.
   - INSERT 문은 하나만 쓴다: `INSERT INTO app.entitlement (id, company_id, subscription_id, feature_code, limit_value, valid_from, valid_to) VALUES (app.uuidv7(), $1, $2, $3, $4, clock_timestamp(), (($5::date + 1)::timestamp at time zone 'Asia/Seoul'))`, `$5 = s.endsOn`. 행마다 한 번 부른다.

### §2 `src/server/billing/payments/effects.ts`

1. `PaymentRow.quote_snapshot` 타입(:12-22)에 `amountKrw?: string; listAmountKrw?: string; discountKrw?: string; couponCode?: string; couponId?: string; addons?: { addon_hometax?: number; addon_bank?: number }; extraSeats?: number;` 를 더한다.
2. :97 `set_company_modules_access` 줄 바로 앞에 `await applyPaidEntitlements(client, row, subscriptionId);` 한 줄. import 는 `./paidExtras`. 그 밖 줄은 바꾸지 않는다(TOKEN 분기 :38-41 은 그대로 먼저 return).

### §3 `src/server/billing/payments/confirm.ts`

1. :109 와 :111 사이(검사 사슬이 끝난 뒤, `if (mismatchReason)` 앞)에 `if (!mismatchReason && paymentRow.kind === 'SUBSCRIPTION') mismatchReason = await redeemSnapshotCoupon(client, paymentRow);` 한 줄. import 는 `./paidExtras`.
2. 이 한 줄로 쿠폰 실패는 기존 :111-115(취소 → applyFailed → FAILED 반환)를 그대로 탄다. :111-118 은 바꾸지 않는다.

### §4 보고서·커밋

`REPORT_PGR83-APPLYPAID.md`: §0 첫 실행 실패 목록, 시험 이름별 결과, verify 전체 출력 꼬리, 바꾼 파일 줄 수. 커밋: `feat(billing): PGR83 결제 확정 때 쿠폰 사용 기록과 추가 좌석·부가 옵션 개통`.

## 금지 (쉬운 길 이름으로)

- 쿠폰 실패를 `throw` 로 처리하지 마라 — tx 가 ROLLBACK 되어 돈은 빠졌는데 결제가 PENDING 으로 남는다. confirm.ts:111-115 의 취소 길만 쓴다.
- `redeemCoupon` 을 applyPaid 뒤로 옮기지 마라(applyPaid 안에서 청구서가 PAID 가 된 뒤 실패하면 되돌릴 길이 throw 뿐이다).
- 부가 옵션을 `apply_module_purchase` 의 모듈 목록에 넣지 마라(INVALID_MODULE_ID 로 거부, 0060_module_purchase.sql).
- 좌석·부가 옵션을 기존 무기한 entitlement 행을 UPDATE 해서 넣지 마라(bootstrap.ts:60-67 행은 기간이 끝나면 돌아갈 기준이다). 새 행 INSERT 만.
- 기존 시험(w4_bs1_payment·w4_bs1_webhook·w4_bs2_reconcile·w4_bs2_autopay_renewal·pgr79_supersede·pgr70_token_paid·pgr65a_module_purchase)의 단언을 고치거나 지우거나 skip 하지 마라. 깨지면 구현을 고친다.
- couponStore.ts·0065 마이그레이션·quote.ts 는 owns 밖이다. 고치지 마라.
- 하네스·시험은 포그라운드로만 돌린다. 백그라운드로 띄우고 기다리지 마라. WSL PG 가 꺼져 있으면(ECONNREFUSED 5432) `wsl -d Ubuntu -u root -- service postgresql start` 를 포그라운드로 한 번 부르고 다시 돌린다.
