---
intent: "PGR82-QUOTEEXT: v2 견적·결제 준비 입력에 쿠폰 코드(couponCode)·부가 옵션(addons)·추가 좌석(extraSeats)을 받아 서버가 금액을 계산한다. 서버 플래그 billing.checkout_extended 가 켜지기 전에는 새 필드를 400 으로 거부한다(화면 전환은 PGR88). 쿠폰 사용 기록은 결제 확정(PGR83)에서 한다"
risk: high
base: "62592145"
owns:
  - src/server/billing/schemas.ts
  - src/server/billing/types.ts
  - src/server/billing/quote.ts
  - src/server/billing/quoteExtras.ts
  - src/server/billing/quoteExtras.test.ts
  - tests/pg/pgr82_quote_extended.test.ts
  - REPORT_PGR82-QUOTEEXT.md
owns_source: "클로드 조사(rebuild/pgr35-all HEAD 39dcd9bb, 사실 원문 A:/lanes/_drafts/PGR82-QUOTEEXT/FACTS.md) + PGR81 계약의 couponStore.ts. calculateQuote 호출부는 src/app/api/v2/billing/quote/route.ts:10, src/server/billing/payments/prepare.ts:50, src/server/billing/autopay/renewal.ts:72 셋이고 셋 다 고치지 않는다(새 필드는 선택이라 기존 입력 그대로 통과). quoteInputSchema 사용처는 payments/schemas.ts:4(preparePaymentSchema 가 같은 객체), v2/billing/quote/route.ts:7. 출력 전체 toEqual 단언은 tests/pg/w4_b_quote.test.ts:46 하나(키 9개) — 새 출력 키는 값이 있을 때만 넣는다. 변조 필드 거부 시험 w4_b_quote.test.ts:82 는 price_krw·amount·discount 키라 새 키와 겹치지 않는다. 줄 수 quote.ts 109, schemas.ts 36, types.ts 71."
tests_checked: "지킬 시험(단언 변경 금지): tests/pg/w4_b_quote.test.ts, tests/pg/w4_b_http.test.ts, tests/pg/pgr64_module_quote.test.ts, tests/pg/pgr65a_module_purchase.test.ts, tests/pg/pgr65a_module_access.test.ts, tests/pg/pgr79_supersede.test.ts, tests/pg/w4_bs1_payment.test.ts, tests/pg/w4_bs1_webhook.test.ts, tests/pg/w4_bs2_autopay_renewal.test.ts, tests/pg/w4_bs2_reconcile.test.ts, tests/pg/w4_bs2_refund.test.ts, tests/pg/w4_bs2_refund_fix.test.ts, tests/pg/w4_bs2_refund_reconcile.test.ts, tests/pg/pgr81_coupon_store.test.ts."
verify: npx tsc --noEmit -p . && npm run typecheck:strict && npx vitest run src/server/billing && npx vitest run -c vitest.pg.config.mts tests/pg/pgr82_quote_extended.test.ts tests/pg/w4_b_quote.test.ts tests/pg/w4_b_http.test.ts tests/pg/pgr64_module_quote.test.ts tests/pg/pgr65a_module_purchase.test.ts tests/pg/pgr65a_module_access.test.ts tests/pg/pgr79_supersede.test.ts tests/pg/w4_bs1_payment.test.ts tests/pg/w4_bs1_webhook.test.ts tests/pg/w4_bs2_autopay_renewal.test.ts tests/pg/w4_bs2_reconcile.test.ts tests/pg/w4_bs2_refund.test.ts tests/pg/w4_bs2_refund_fix.test.ts tests/pg/w4_bs2_refund_reconcile.test.ts tests/pg/pgr81_coupon_store.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && node scripts/harness/kst-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR82-QUOTEEXT v2 견적에 쿠폰·부가 옵션·추가 좌석 (v2 결제 쿠폰 조각 ③)

## 확정 사실 (클로드 조사 끝 — 다시 조사하지 마라)
- `quoteInputSchema`(schemas.ts:4-17)는 `.strict()` + `.refine` 이다. 지금은 couponCode·addons·extraSeats 를 모르는 키로 400 `VALIDATION_ERROR`(defineRoute.ts:58-62) 처리한다. 스키마에 넣으면 허용되므로 **플래그 거부는 calculateQuote 안에서** 한다. `preparePaymentSchema`(payments/schemas.ts:4)는 같은 객체라 결제 준비도 자동으로 새 필드를 받는다.
- `calculateQuote`(quote.ts:7-108): :32-37 좌석 수를 plan features `maxStaff`/`minStaff` 로만 검사, :46-57 모듈 분기(금액에 좌석 미사용), :58-65 플랜 분기, :88-90 세금 = `amountKrw * basisPoints / 10000n`(내림), :92-94 `recurringTotalKrw`(모듈 있을 때만), :96-108 반환.
- `quote_snapshot` 은 QuoteOutput 전체 JSON(prepare.ts:111)이다. 새 출력 필드는 스냅샷에 자동으로 실린다. 결제 확정(PGR83)이 스냅샷의 `couponId`·`listAmountKrw`·`discountKrw` 로 `redeemCoupon` 을 부른다.
- 갱신(renewal.ts:72-95)은 `recurringTotalKrw` 와 비교한다. 그래서 **`recurringTotalKrw` 에는 쿠폰 할인을 빼지 않는다**(정가 기준). 부가 옵션·추가 좌석 금액은 넣는다(갱신 유지는 PGR84).
- 부가 옵션: `ADDON_CATALOG`(src/lib/subscription/moduleCatalog.ts:31, `ADDON_IDS` :64)의 `addon_hometax`(회사당 월 40,000원, unit COMPANY) · `addon_bank`(계좌당 월 7,000원, unit ACCOUNT). 둘 다 `sellable:false` 라 `calculateModuleQuote` 에 넣으면 `MODULE_NOT_FOR_SALE` 이다 → 모듈 목록에 넣지 말고 따로 계산한다. 가격 덮어쓰기는 모듈과 같은 키 `billing.module_price_<id>`(modulePrices.ts:10-23 과 같은 읽기·범위 규칙, 범위 밖이면 카탈로그 가격).
- 추가 좌석: 사장님 결정 (a) 기본값 C — **회사 전체 좌석 하나**. 한도 = plan `maxStaff` + extraSeats. 단가는 플랫폼 설정 `billing.extra_seat_price`(정수 1~10,000,000). 설정이 없으면 판매하지 않는다(옛 규칙: 단가 0 이면 409 `EXTRA_SEATS_NOT_FOR_SALE`, seatPurchase.ts). 단가는 사장님이 정할 사업 값이라 이번에 기본값을 넣지 않는다.
- 배정 인원 수: seats.ts 와 같은 조건 `SELECT COUNT(*)::int FROM app.seat_assignment WHERE company_id=$1 AND subscription_id=$2 AND cancelled_at IS NULL AND assigned_at <= clock_timestamp() AND (released_at IS NULL OR released_at > clock_timestamp())`. 구독은 `SELECT id FROM app.subscription WHERE company_id=$1 AND status='ACTIVE' AND cancelled_at IS NULL ORDER BY starts_on DESC LIMIT 1`(견적은 잠그지 않는다 — `FOR UPDATE` 금지). **ACTIVE 구독이 없으면 배정 인원은 0** 으로 보고 오류를 내지 않는다(첫 가입 견적).
- 쿠폰 계산: PGR81 의 `evaluateCoupon(db, { code, baseAmount, selectedModules, modulePrices })`(src/server/billing/coupons/couponStore.ts). 회사 컨텍스트(`app.current_company_id()`)가 필요하다 — 라우트의 defineRoute 가 `app.begin_request` 를 이미 부른 트랜잭션 안이다. 오류 정규화는 `normalizeCouponError`(src/lib/billing/coupons/couponErrorNormalize.ts:13-31: NOT_FOUND·EXPIRED·INACTIVE·NOT_STARTED 를 `COUPON_INVALID` 하나로, status 기본 400).
- `HttpError(status, code, message)`(src/server/http/errors.ts:1-7).
- 줄 수 상한 200(line-guard 기준선 0). 새 로직은 `quoteExtras.ts` 로 뺀다.

## §0 할 일 1번: 실패하는 시험부터
`tests/pg/pgr82_quote_extended.test.ts` 를 새로 만든다. 준비부는 `tests/pg/pgr64_module_quote.test.ts:1-30`(initTestDb·createTestToken·makeReq, HTTP 경유)을 따르고 `initTestDb('pgr82_quote')`. 견적은 `POST` from `@/app/api/v2/billing/quote/route`, 결제 준비는 `POST` from `@/app/api/v2/billing/payments/prepare/route`(Idempotency-Key 헤더 필요)로 부른다. 회사 A 결제 기초는 `seedBillingForCompany`(tests/pg/fixtures/bs1_payment_fixture.ts:20, plan `maxStaff:10`)로 넣고, 결제 준비 환경값은 같은 파일 `TEST_ENV`(:13)를 tests/pg/w4_bs1_payment.test.ts 와 같은 방식으로 적용하고, 결제 준비 라우트는 `payment:create` 권한이 필요하므로 beforeAll 에서 `grantPayment(admin, env.seed.companyAId, env.seed.memberAId)`(같은 파일 :49)를 부른다. 요청은 `pgr3_0_fixture.ts:147` 의 `makeReq`(객체 인자, pgr64_module_quote.test.ts:27 과 같은 형태)만 쓴다 — bs1_payment_fixture.ts:155 의 `makeReq` 는 import 하지 않는다. 플랫폼 설정·쿠폰·좌석 배정은 postgres adminClient 로 직접 INSERT 한다(`INSERT INTO app.platform_setting (setting_key, value) VALUES ($1, $2::jsonb) ON CONFLICT (setting_key) DO UPDATE SET value = excluded.value`, 쿠폰은 PGR81 시험과 같은 `app.platform_coupon` INSERT, 좌석 배정은 tests/pg/w4_b_rights.test.ts:46 의 INSERT). 모듈 견적 입력은 `{ planVersionId, seats: 1, startsOn, endsOn, modules: ['core'] }`(날짜는 w4_b_quote.test.ts 와 같은 값). 기대 금액은 시험 안에서 `core` 가격(`getModulePrices` 기본값)으로 계산해 단언한다. §1~§3 전에 돌려 실패를 보고서에 적는다.

| 이름 | 준비·호출 | 기대 |
|---|---|---|
| Q1 `'플래그가 꺼져 있으면 새 필드 셋 다 400 CHECKOUT_FIELD_NOT_ENABLED'` | 설정 없음. couponCode / addons / extraSeats 를 하나씩 넣어 견적 3번, 결제 준비 1번(couponCode) | 넷 다 400, `error.code='CHECKOUT_FIELD_NOT_ENABLED'`; 결제 준비 뒤 adminClient `SELECT count(*)::int FROM app.payment WHERE company_id=$1` 이 호출 전과 같음 |
| Q2 `'플래그가 켜지면 은행 2계좌는 14000 이 더해진다'` | `billing.checkout_extended=true` → `addons: { addon_bank: 2 }` | 200, `amountKrw = core + 14000`, `taxAmountKrw = floor(amount*세율)`, `recurringTotalKrw` 도 14000 포함, 본문 `addons` = `{ addon_bank: 2 }` |
| Q3 `'홈택스는 1 만, 은행은 1~50 만 받는다'` | `addon_hometax: 2` / `addon_bank: 0` / `addon_bank: 51` / `addons: { addon_x: 1 }` | 넷 다 400 `VALIDATION_ERROR` |
| Q4 `'부가 옵션 가격은 billing.module_price_<id> 설정을 따른다'` | `billing.module_price_addon_bank=9000` → `addon_bank: 2`; 그다음 설정을 `-1` 로 → 같은 견적 | 첫 `core + 18000`, 두 번째 카탈로그 가격 `core + 14000` |
| Q5 `'추가 좌석 단가 설정이 없으면 409 EXTRA_SEATS_NOT_FOR_SALE'` | 플래그만 켬 → `extraSeats: 3` | 409, `EXTRA_SEATS_NOT_FOR_SALE` |
| Q6 `'추가 좌석 3 은 단가 5000 으로 15000, 좌석 한도는 maxStaff+3'` | `billing.extra_seat_price=5000` → `extraSeats: 3, seats: 13` / `extraSeats: 3, seats: 14` | 첫 200, `amountKrw = core + 15000`, 본문 `extraSeats=3`; 두 번째 400 `QUOTE_UNAVAILABLE` |
| Q7 `'배정 인원보다 한도가 작아지면 409 SEAT_BELOW_ASSIGNED'` | 회사 A 구독에 좌석 배정 12건 INSERT → `extraSeats: 1`(한도 11) | 409, `SEAT_BELOW_ASSIGNED` |
| Q8 `'정률 10% 쿠폰은 목록가에서 할인하고 세금은 할인 뒤 금액에, 정가 갱신액은 할인 없이'` | PERCENTAGE 10 쿠폰 `TEN10`(modules `'{}'` = 전체 대상) → `couponCode: 'ten10', addons: { addon_bank: 1 }` | 200, `listAmountKrw = core + 7000`, `discountKrw = floor(list*0.1)`, `amountKrw = list - discount`, `taxAmountKrw = floor(amount*세율)`, `recurringTotalKrw = list + floor(list*세율)`, `couponCode='TEN10'`, `couponId` = 그 쿠폰 id |
| Q9 `'없는 쿠폰과 만료 쿠폰은 같은 400 COUPON_INVALID 본문'` | `couponCode: 'NOPE999'` / valid_to 어제인 쿠폰 코드 | 둘 다 400, `error.code='COUPON_INVALID'`, 두 응답 본문 JSON 이 같다 |
| Q10 `'모듈 한정 쿠폰이 선택 모듈과 안 맞으면 400 COUPON_MODULE_NOT_ELIGIBLE'` | modules `['hr']` 쿠폰 → 견적 modules `['core']` | 400, `COUPON_MODULE_NOT_ELIGIBLE` |
| Q11 `'모듈 없는 플랜 견적에 모듈 한정 쿠폰은 400 COUPON_MODULE_NOT_ELIGIBLE'` | 같은 쿠폰 → modules 없는 견적 | 400, `COUPON_MODULE_NOT_ELIGIBLE` |
| Q12 `'정액 쿠폰이 금액 이상이면 400 FINAL_AMOUNT_ZERO_OR_LESS'` | FIXED_AMOUNT 10,000,000 쿠폰 | 400, `FINAL_AMOUNT_ZERO_OR_LESS` |
| Q13 `'일할 견적에 새 필드를 넣으면 400 QUOTE_UNAVAILABLE'` | 플래그 켬 → `prorate: true, couponCode: 'TEN10'` | 400, `QUOTE_UNAVAILABLE` |
| Q14 `'결제 준비는 할인된 총액으로 결제를 만들고 스냅샷에 쿠폰을 싣되 사용 기록은 만들지 않는다'` | Q8 입력으로 결제 준비 | 201; adminClient: payment `amount_krw` = 견적 `totalKrw`, `quote_snapshot->>'couponId'` = 쿠폰 id, `quote_snapshot->>'discountKrw'` = 할인액; `app.coupon_redemption` 0행, 쿠폰 `current_uses=0` |
| Q16 `'ACTIVE 구독이 없는 회사의 추가 좌석 견적은 배정 0 으로 계산'` | 회사 B 에 `bs1_payment_fixture.ts:29` 와 같은 plan_version(`'{"maxStaff":10}'`, price_krw 100000)만 INSERT 하고 구독은 넣지 않는다. 플래그·`billing.extra_seat_price=5000` → 회사 B 사용자 토큰으로 modules 없는 견적 `extraSeats: 2` | 200, `amountKrw = '110000'`, `extraSeats=2` |
| Q17 `'모듈 없는 플랜 견적에 쿠폰을 쓰면 recurringTotalKrw 는 할인 전 정가로 실린다'` | FIXED_AMOUNT 10000 쿠폰 `FLAT10K`(modules `'{}'`) → 회사 A `bs1_payment_fixture.ts` 의 `QUOTE_INPUT`(modules 없음) + `couponCode: 'flat10k'` | 200, `listAmountKrw='100000'`, `discountKrw='10000'`, `amountKrw='90000'`, `recurringTotalKrw = String(100000 + floor(100000*세율))`; 본문에 `modules` 키 없음 |
| Q15 `'새 필드가 없으면 출력 키는 그대로'` | 플래그 켬 → 새 필드 없는 모듈 견적 | 본문 키 집합에 `couponCode`·`couponId`·`listAmountKrw`·`discountKrw`·`addons`·`extraSeats` 없음 |

## §1 `schemas.ts` · `types.ts`
- `quoteInputSchema` 의 `.object({...})` 안에 아래 세 줄을 더한다(`.strict()`·`.refine` 은 그대로).
```ts
    couponCode: z.string().trim().min(3).max(30).regex(/^[A-Za-z0-9_-]+$/).optional(),
    addons: z.object({ addon_hometax: z.literal(1).optional(), addon_bank: z.number().int().min(1).max(50).optional() }).strict().optional(),
    extraSeats: z.number().int().min(1).max(500).optional(),
```
- `QuoteInput`(types.ts:20-27)에 `couponCode?: string; addons?: QuoteAddons; extraSeats?: number;` 를, `export interface QuoteAddons { addon_hometax?: 1; addon_bank?: number }` 를 더한다.
- `QuoteOutput`(types.ts:29-42)에 `listAmountKrw?: string; discountKrw?: string; couponCode?: string; couponId?: string; addons?: QuoteAddons; extraSeats?: number;` 를 더한다.

## §2 새 파일 `src/server/billing/quoteExtras.ts`
아래 6개만 export 한다. 모든 금액은 `bigint`.
1. `export const CHECKOUT_EXTENDED_KEY = 'billing.checkout_extended'`, `export const EXTRA_SEAT_PRICE_KEY = 'billing.extra_seat_price'`.
2. `export function hasExtendedFields(input: QuoteInput): boolean` — `couponCode !== undefined || addons !== undefined || extraSeats !== undefined`.
3. `export async function assertExtendedAllowed(client: PoolClient, input: QuoteInput): Promise<void>` — 새 필드가 없으면 바로 끝. 있으면 `SELECT app.platform_setting_get($1) AS v` 의 `v === true` 가 아니면 `throw new HttpError(400, 'CHECKOUT_FIELD_NOT_ENABLED', '아직 사용할 수 없는 결제 항목입니다')`. 켜져 있어도 `input.prorate === true` 면 `throw new HttpError(400, 'QUOTE_UNAVAILABLE', '일할 결제에는 아직 쓸 수 없는 항목입니다')`.
4. `export async function priceAddons(client: PoolClient, addons: QuoteAddons | undefined): Promise<bigint>` — 없으면 0n. 키마다 단가 = `billing.module_price_<id>` 설정값(정수이고 0 이상 `MODULE_PRICE_MAX` 이하일 때, modulePrices.ts 와 같은 규칙) 아니면 `ADDON_CATALOG.find((a) => a.id === id)!.price`(ADDON_CATALOG 는 배열이다, moduleCatalog.ts:31). 홈택스는 단가 × 1, 은행은 단가 × 수량.
5. `export async function priceExtraSeats(client: PoolClient, companyId: string, extraSeats: number | undefined, maxStaff: number | null, perSeatPlan: boolean): Promise<bigint>` — 없으면 0n. `maxStaff === null` 이면 `throw new HttpError(400, 'QUOTE_UNAVAILABLE', '좌석 제한이 없는 요금제입니다')`. `perSeatPlan` 이면(좌석 수로 이미 과금하는 플랜, quote.ts:58-65 의 per_seat_price_krw·perSeatPriceKrw·`pricing_model==='PER_SEAT'` 조건과 같은 판정) 이중 과금을 막기 위해 `throw new HttpError(400, 'QUOTE_UNAVAILABLE', '좌석당 요금제에는 추가 좌석을 살 수 없습니다')`. 단가 설정이 정수 1~10,000,000 이 아니면 `throw new HttpError(409, 'EXTRA_SEATS_NOT_FOR_SALE', '추가 좌석을 판매하지 않습니다')`. 회사 최신 ACTIVE 구독의 배정 인원(확정 사실의 SQL)이 `maxStaff + extraSeats` 보다 크면 `throw new HttpError(409, 'SEAT_BELOW_ASSIGNED', '배정된 인원보다 좌석을 줄일 수 없습니다')`. 반환 단가 × extraSeats.
6. `export async function applyCoupon(client: PoolClient, code: string, listAmountKrw: bigint, modules: string[] | undefined): Promise<{ couponCode: string; couponId: string; discountKrw: bigint }>` — `evaluateCoupon(client, { code, baseAmount: Number(listAmountKrw), selectedModules: Object.fromEntries((modules ?? []).map((m) => [m, true])), modulePrices: await getModulePrices(client) })`. `selectedModules` 는 모듈이 없어도 빈 객체로 넘긴다(Q11). `valid` 가 아니면 `const n = normalizeCouponError({ error: r.errorCode, message: r.errorMessage })`(PGR81 의 evaluateCoupon 반환에 `errorMessage` 가 없으면 couponStore.ts 를 고치지 말고 `message` 없이 넘긴다) 후 `throw new HttpError(n.status, n.error, n.message)`. 성공이면 `couponCode = code.trim().toUpperCase()`, `couponId = r.couponId`, `discountKrw = BigInt(r.discountAmount)`.

## §3 `quote.ts` 연결 (이 순서 그대로)
1. :12 parse 바로 뒤에 `await assertExtendedAllowed(client, input);`.
2. :32-34 좌석 상한 검사를 `input.seats > maxStaff + (input.extraSeats ?? 0)` 로 바꾼다(maxStaff 가 null 이면 지금처럼 검사 안 함). :35-37 minStaff 검사는 그대로.
3. :46-65 의 기존 금액 계산은 그대로 두고, 그 뒤에 `const extrasKrw = (await priceAddons(client, input.addons)) + (await priceExtraSeats(client, companyId, input.extraSeats, maxStaff, perSeatPlan));`(`perSeatPlan` 은 :58-65 플랜 분기의 좌석당 과금 조건을 모듈 없는 견적에서만 true 로 하는 불리언 — 모듈 견적은 false) → `amountKrw += extrasKrw;` → 모듈 분기면 `recurringAmountKrw = recurringAmountKrw! + extrasKrw;`.
4. `const listAmountKrw = amountKrw;` → `couponCode` 가 있으면 `const c = await applyCoupon(client, input.couponCode, listAmountKrw, input.modules); amountKrw = listAmountKrw - c.discountKrw;`. 쿠폰은 `recurringAmountKrw` 를 바꾸지 않는다. 쿠폰이 있고 `recurringAmountKrw === null`(모듈 없는 플랜 견적)이면 `recurringAmountKrw = listAmountKrw;` 로 둔다 — 자동갱신(renewal.ts:80)이 `recurringTotalKrw` 가 없으면 할인된 `amount_krw` 를 기준가로 써서 다음 갱신을 가격 인상으로 오판하고 영구 건너뛰기 때문이다(Q17).
5. 세금(:88-94)은 지금 식 그대로 바뀐 `amountKrw`·`recurringAmountKrw` 에 적용한다.
6. 반환(:96-108)에 값이 있을 때만 스프레드로 더한다: `...(c ? { listAmountKrw: listAmountKrw.toString(), discountKrw: c.discountKrw.toString(), couponCode: c.couponCode, couponId: c.couponId } : {})`, `...(input.addons && Object.keys(input.addons).length > 0 ? { addons: { ...input.addons } } : {})`, `...(input.extraSeats ? { extraSeats: input.extraSeats } : {})`, `...(!input.modules && c ? { recurringTotalKrw: recurringTotalKrw! } : {})`(모듈 견적은 기존 :106 스프레드가 이미 싣는다).
- quote.ts 는 200줄 이하를 지킨다.

## §4 단위 시험 `src/server/billing/quoteExtras.test.ts`
가짜 client `{ query: vi.fn() }` 로:
- E1 `'hasExtendedFields: 새 필드 하나라도 있으면 true, 없으면 false'`.
- E2 `'assertExtendedAllowed: 플래그 false 면 CHECKOUT_FIELD_NOT_ENABLED, 새 필드 없으면 query 0회'`.
- E3 `'priceAddons: 설정 9000 이면 은행 2계좌 18000n, 설정 범위 밖이면 카탈로그 가격'`.
- E4 `'priceExtraSeats: 단가 설정 없으면 409 EXTRA_SEATS_NOT_FOR_SALE, maxStaff null 이면 400'`.

## §5 범위 밖 (다음 조각 — 이번에 하지 마라)
- 결제 확정에서 쿠폰 사용 기록·재검증(PGR83), 갱신 때 부가 옵션·좌석 유지와 좌석 한도 기록(PGR83·84), 환불 때 쿠폰 복원(PGR85), 일할 결제에 새 필드(PGR86), 화면 분기 해제·플래그 켜기·쿠폰 입력 레이트리밋(PGR88).
- **플래그 `billing.checkout_extended` 는 PGR83 이 병합되기 전에 운영에서 켜지 마라** — 켜면 할인은 되는데 사용 기록이 안 남아 한도가 무력화된다. 이번 조각은 설정 행을 만들지 않는다(시험 DB 에서만 INSERT).

## 완료
- verify 전체 exit 0.
- `REPORT_PGR82-QUOTEEXT.md`: §0 실패 기록, 각 § 변경 파일:줄, PG 시험 Q1~Q16·단위 E1~E4 결과 숫자, 남은 막음 표(일할+새 필드 400 `QUOTE_UNAVAILABLE` — 기다리는 조각 PGR86, 플래그 기본 꺼짐 — 기다리는 조각 PGR88).
- 커밋 1개: `feat(billing): PGR82 v2 견적에 쿠폰·부가 옵션·추가 좌석(서버 플래그 뒤)`

## 금지
- 기존 시험 단언 삭제·완화·skip, 기대값 변경 금지(tests_checked 목록). `tests/pg/w4_b_quote.test.ts:46` 의 출력 키 9개를 바꾸지 마라.
- `src/server/billing/quote.ts:46-65` 의 기존 금액 식, `modules/moduleQuote.ts`, `payments/prepare.ts`, `autopay/renewal.ts`, 라우트 파일 수정 금지(owns 밖).
- 부가 옵션을 `calculateModuleQuote` 의 모듈 목록에 넣지 마라. `ADDON_CATALOG` 의 `sellable` 을 바꾸지 마라.
- 쿠폰 할인을 `recurringTotalKrw` 에 반영하지 마라. 프런트가 보낸 금액·할인액 필드를 받지 마라(스키마에 추가 금지).
- 추가 좌석 단가에 기본값을 코드로 넣지 마라(설정 없으면 409). 플래그 설정 행을 마이그레이션·시드로 만들지 마라.
- 새 필드 오류를 503 으로 바꾸지 마라. 플래그 검사를 시험 환경 분기(`NODE_ENV`, `VITEST`)로 건너뛰지 마라.
