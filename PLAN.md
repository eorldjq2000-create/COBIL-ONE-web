---
intent: "PGR84-RENEWEXTRAS: 자동갱신(renewDueSubscriptions)이 지난 결제 스냅샷의 부가 옵션(addons)·추가 좌석(extraSeats)을 다음 기간 견적에 그대로 싣는다. 쿠폰은 싣지 않는다(정가 갱신). 판매 플래그 billing.checkout_extended 가 나중에 꺼져도 이미 산 항목의 갱신은 막지 않는다"
risk: high
base: "c1afb33a"
owns:
  - src/server/billing/autopay/renewal.ts
  - src/server/billing/quote.ts
  - src/server/billing/quoteExtras.ts
  - src/server/billing/quoteExtras.test.ts
  - tests/pg/pgr84_renewal_extras.test.ts
  - REPORT_PGR84-RENEWEXTRAS.md
owns_source: "클로드 조사(PGR83 병합 기준). 바뀌는 기존 파일은 billing/quote.ts(calculateQuote 네 번째 인자 opts), billing/quoteExtras.ts(assertExtendedAllowed 의 opts.renewal), billing/autopay/renewal.ts(:72-78 스냅샷 addons·extraSeats 전달) 셋. calculateQuote 호출부는 quote/route.ts:10·payments/prepare.ts:50·autopay/renewal.ts:72 셋이고 renewal 만 고친다."
tests_checked:
  - "calculateQuote 호출부: src/app/api/v2/billing/quote/route.ts:10, src/server/billing/payments/prepare.ts:50, src/server/billing/autopay/renewal.ts:72 — 앞의 둘은 새 4번째 인자를 넘기지 않으므로 고치지 않는다. w4_b_quote·pgr82_quote_extended·w4_bs2_autopay_renewal·pgr83_paid_extras 는 verify 에 넣어 수정 없이 통과해야 한다"
verify: npx tsc --noEmit -p . && npm run typecheck:strict && npx vitest run src/server/billing && npx vitest run -c vitest.pg.config.mts tests/pg/pgr84_renewal_extras.test.ts tests/pg/w4_bs2_autopay_renewal.test.ts tests/pg/pgr83_paid_extras.test.ts tests/pg/pgr82_quote_extended.test.ts tests/pg/w4_b_quote.test.ts tests/pg/pgr64_module_quote.test.ts tests/pg/pgr65a_module_purchase.test.ts tests/pg/w4_bs1_payment.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && node scripts/harness/firebase-ratchet.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR84-RENEWEXTRAS — 자동갱신이 부가 옵션·추가 좌석을 유지

## 확정 사실 (클로드 조사)

- `renewDueSubscriptions`(src/server/billing/autopay/renewal.ts, 174줄): :56-64 직전 PAID 결제의 `quote_snapshot` 을 `snap` 으로 읽는다. :66-71 다음 기간 startsOn·endsOn 계산. :72-78 `calculateQuote(client, route.target_company_id, { planVersionId: snap.planVersionId, seats: snap.seats, startsOn, endsOn, ...(modules 있으면 { modules }) })` — **지금은 addons·extraSeats 를 넘기지 않아 갱신 때 사라진다.** :80 `const baselineKrw = typeof snap.recurringTotalKrw === 'string' ? snap.recurringTotalKrw : prevPay.amount_krw;`, :81-89 새 총액이 기준가보다 크면 outbox `renewal_price_increase` 후 SKIPPED. :91-105 청구서·결제(스냅샷 = 새 견적 전체) INSERT.
- PGR82 이후 `calculateQuote(client, companyId, rawInput)`(quote.ts:8-12)는 parse 바로 뒤 `assertExtendedAllowed(client, input)`(quoteExtras.ts)를 부른다. 새 필드가 있고 플래그 `billing.checkout_extended` 가 true 가 아니면 400 `CHECKOUT_FIELD_NOT_ENABLED`. 갱신 루프는 이 throw 를 :149-152 `catch` 에서 `summary.errors++` 로 삼킨다 → 플래그가 꺼지면 이미 산 고객의 갱신이 매번 실패한다.
- PGR82 이후 스냅샷의 `recurringTotalKrw` 는 쿠폰 할인 전 정가 + 부가 옵션 + 추가 좌석(세금 포함)이다. 모듈 없는 플랜 견적도 쿠폰이 있으면 실린다(PGR82 Q17). 그래서 쿠폰 없이 같은 부가 옵션·좌석으로 다시 견적하면 가격이 같을 때 기준가와 같다.
- PGR83 이후 갱신 결제도 `confirmPayment` → `applyPaid` → `applyPaidEntitlements` 를 타므로, 새 견적 스냅샷에 addons·extraSeats 가 있으면 새 기간의 entitlement 행이 자동으로 생긴다. 쿠폰이 없으면 `redeemSnapshotCoupon` 은 아무것도 안 한다.
- 시험 준비는 tests/pg/w4_bs2_autopay_renewal.test.ts:1-77(모킹·`setupInitialPaid`)을 따른다.

## 할 일

### §0 실패하는 시험 먼저

`tests/pg/pgr84_renewal_extras.test.ts` 를 만든다. tests/pg/w4_bs2_autopay_renewal.test.ts:1-64 를 그대로 옮기되 `initTestDb('pgr84_renew')` 로 하고, beforeAll 끝에 adminClient 로 `INSERT INTO app.platform_setting (setting_key, value) VALUES ('billing.checkout_extended', 'true'::jsonb), ('billing.extra_seat_price', '5000'::jsonb) ON CONFLICT (setting_key) DO UPDATE SET value = excluded.value` 를 넣는다. `setupInitialPaid` 는 :66-76 과 같되 견적·결제 준비 입력을 인자 `body` 로 받는다(`calculateQuote(client as any, companyAId, body)` 와 prepare 본문 둘 다 `body`). `setupInitialPaid` 의 첫 정리문(:67) 맨 앞에 `DELETE FROM app.coupon_redemption; DELETE FROM app.entitlement WHERE feature_code IN ('maxStaff','addon_hometax','addon_bank') AND valid_to IS NOT NULL;` 를 더한다(coupon_redemption 은 payment 를 FK 로 물고 있어 payment 보다 먼저 지워야 하고, 앞 시험의 좌석·부가 옵션 행이 다음 시험에 남지 않게 한다). `afterEach` 에서 두 설정을 `checkout_extended=true`, `extra_seat_price=5000` 으로 되돌린다(시험 안에서 복원하지 않는다 — 단언이 실패하면 복원이 건너뛰어진다). 각 시험은 `setupInitialPaid` 로 시작한다.

| 시험 이름 | 입력 | 기대 |
|---|---|---|
| R1 `'갱신 결제는 지난 결제의 부가 옵션·추가 좌석을 그대로 싣는다'` | `setupInitialPaid({ ...QUOTE_INPUT, seats: 13, extraSeats: 3, addons: { addon_bank: 2 } })` → `renewDueSubscriptions()` | `renewed=1`; 갱신 결제(`renewal_key = 'sub:'||subId||':'||oldEndsOn`) `quote_snapshot->'addons'` = `{ addon_bank: 2 }`, `(quote_snapshot->>'extraSeats')::int = 3`, `amount_krw` = 첫 결제 `amount_krw`; 갱신 결제 PAID 뒤 회사 A `feature_code='maxStaff'` 행 중 `valid_to` 가 가장 늦은 행 `limit_value::int=13`, 그 `valid_to` = `((갱신 견적 endsOn)::date + 1)::timestamp at time zone 'Asia/Seoul'`; 같은 `valid_to` 의 `feature_code='addon_bank'` 행 1개, `limit_value::int=2` |
| R2 `'첫 결제 쿠폰은 갱신에 실리지 않고, 정가로 갱신된다'` | FIXED_AMOUNT 10000 FIRST 쿠폰 `REN10K`(modules `'{}'`, tests/pg/pgr81_coupon_store.test.ts 와 같은 INSERT) → `setupInitialPaid({ ...QUOTE_INPUT, couponCode: 'ren10k' })` → `renewDueSubscriptions()` | `renewed=1`(가격 인상 SKIPPED 아님); 갱신 결제 `amount_krw` = 첫 결제 스냅샷 `recurringTotalKrw`; 갱신 스냅샷에 `couponId`·`couponCode`·`discountKrw` 키 없음; `app.coupon_redemption` 회사 A 그 쿠폰 1행 그대로; outbox `renewal_price_increase` 0건 |
| R3 `'판매 플래그가 꺼져도 이미 산 항목의 갱신은 된다'` | `setupInitialPaid({ ...QUOTE_INPUT, seats: 12, extraSeats: 2, addons: { addon_hometax: 1 } })` → adminClient `UPDATE app.platform_setting SET value='false'::jsonb WHERE setting_key='billing.checkout_extended'` → `renewDueSubscriptions()` | `renewed=1`, `errors=0`; 갱신 스냅샷 `addons` = `{ addon_hometax: 1 }`, `(quote_snapshot->>'extraSeats')::int = 2` |
| R4 `'추가 좌석 단가가 오르면 갱신을 건너뛰고 가격 인상 알림'` | `setupInitialPaid({ ...QUOTE_INPUT, seats: 11, extraSeats: 1 })` → `billing.extra_seat_price` 를 6000 으로 → `renewDueSubscriptions()` | `skipped=1`, `payCallCount=0`(갱신 결제 시도 없음); outbox `topic='renewal_price_increase'` 1건 |
| R5 `'새 필드 없는 갱신은 그대로'` | `setupInitialPaid(QUOTE_INPUT)` → `renewDueSubscriptions()` | `renewed=1`; 갱신 스냅샷에 `addons`·`extraSeats`·`couponId` 키 없음 |

`src/server/billing/quoteExtras.test.ts` 에 단위 시험 1개를 더한다: E5 `'assertExtendedAllowed: renewal 이면 플래그를 읽지 않는다'` — 새 필드가 있는 입력 + `{ renewal: true }` → throw 없음, `client.query` 0회; 같은 입력 + `{ renewal: true }` + `prorate: true` → 400 `QUOTE_UNAVAILABLE`.

§1~§3 전에 두 시험을 돌려 실패를 보고서에 적는다.

### §1 `src/server/billing/quoteExtras.ts`

`assertExtendedAllowed(client, input)` 시그니처를 `assertExtendedAllowed(client: PoolClient, input: QuoteInput, opts?: { renewal?: boolean })` 로 바꾼다. 새 필드가 없으면 지금처럼 바로 끝. `opts?.renewal === true` 면 **플래그 조회(`platform_setting_get`)만 건너뛴다.** `prorate === true` 거부는 renewal 이어도 그대로 한다. `opts` 는 이 함수에만 넘긴다 — 단가 계산(priceAddons·priceExtraSeats)은 갱신에서도 지금 설정값을 그대로 쓴다(단가가 오르면 renewal.ts:80-89 가 가격 인상으로 건너뛴다, R4).

### §2 `src/server/billing/quote.ts`

`calculateQuote(client, companyId, rawInput)`(:7-11)에 네 번째 인자 `opts?: { renewal?: boolean }` 를 더하고, PGR82 가 넣은 `await assertExtendedAllowed(client, input);` 를 `await assertExtendedAllowed(client, input, opts);` 로 바꾼다. 그 밖 줄은 바꾸지 않는다.

### §3 `src/server/billing/autopay/renewal.ts`

:72-78 `calculateQuote` 입력 객체의 modules 스프레드 뒤에 두 줄을 더하고 네 번째 인자 `{ renewal: true }` 를 넘긴다:
```ts
...(snap.addons && Object.keys(snap.addons).length > 0 ? { addons: snap.addons } : {}),
...(typeof snap.extraSeats === 'number' && snap.extraSeats > 0 ? { extraSeats: snap.extraSeats } : {}),
```
`couponCode` 는 넘기지 않는다. :80-89 기준가 비교와 :91 이후는 바꾸지 않는다.

### §4 보고서·커밋

`REPORT_PGR84-RENEWEXTRAS.md`: §0 첫 실행 실패, 시험 이름별 결과, verify 꼬리, 바꾼 파일 줄 수, 남은 막음 표(RECURRING 쿠폰을 갱신에 적용할지 — 사장님 결정 대기, 지금은 정가 갱신). 커밋: `feat(billing): PGR84 자동갱신이 부가 옵션·추가 좌석을 유지`.

## 금지 (쉬운 길 이름으로)

- 갱신에서 플래그를 피하려고 `assertExtendedAllowed` 호출을 지우거나 플래그 검사를 통째로 없애지 마라 — 새 구매(quote 라우트·prepare)는 계속 플래그 뒤에 있어야 한다. renewal 일 때만 건너뛴다.
- `couponCode` 를 갱신 견적에 넘기지 마라(RECURRING 적용은 사장님 결정 전).
- renewal.ts:80 기준가 식(`recurringTotalKrw` 우선)을 바꾸지 마라. R2 가 깨지면 PGR82 의 Q17 동작(스냅샷 `recurringTotalKrw`)을 먼저 확인하고 보고한다 — quote.ts 의 recurringTotalKrw 계산을 이번에 고치지 않는다.
- w4_bs2_autopay_renewal.test.ts 등 기존 시험의 단언을 고치거나 지우거나 skip 하지 마라.
- 하네스·시험은 포그라운드로만 돌린다. 백그라운드로 띄우고 기다리지 마라. WSL PG 가 꺼져 있으면(ECONNREFUSED 5432) `wsl -d Ubuntu -u root -- service postgresql start` 를 포그라운드로 한 번 부르고 다시 돌린다.
