---
intent: "PGR86-MIDTERM: 모듈 구독 기간 중간의 일할(prorate) 결제에서 부가 옵션·추가 좌석을 더 살 수 있게 한다. 입력은 그 기간의 '총수'(줄이기 금지), 금액은 기존 모듈 일할 식(차액 × 남은 일수 / 총 일수, 1원 내림)에 부가 옵션·추가 좌석 차액을 합쳐 계산한다. 일할 결제의 쿠폰은 계속 막는다(사장님 결정 대기)"
risk: high
base: aa23c7f3
owns:
  - src/server/billing/quote.ts
  - src/server/billing/quoteExtras.ts
  - src/server/billing/quoteExtras.test.ts
  - src/server/billing/modules/moduleQuote.ts
  - tests/pg/pgr86_midterm_extras.test.ts
  - REPORT_PGR86-MIDTERM.md
owns_source: "클로드 조사(aa23c7f3 기준, 사실 원문 A:/lanes/_drafts/PGR86-MIDTERM/FACTS.md). 바뀌는 기존 파일은 billing/quote.ts(일할 분기·extras 계산 위치), billing/quoteExtras.ts(일할 거부 범위·좌석 단가 함수), billing/modules/moduleQuote.ts(loadProrationBasis 인자·반환·검사) 셋. loadProrationBasis·prorateAmountKrw 호출부는 quote.ts:53·:57 하나뿐(grep). quoteExtras.test.ts:83 이 일할+추가 좌석 거부를 단언하므로(입력에 쿠폰 없음) 입력에 쿠폰을 더해야 해 owns 에 넣는다."
tests_checked:
  - "loadProrationBasis·prorateAmountKrw 호출부는 src/server/billing/quote.ts:53·:57 하나(grep). 일할 입력을 쓰는 기존 시험은 tests/pg/pgr82_quote_extended.test.ts:339(일할+쿠폰 400), src/server/billing/quoteExtras.test.ts:83, pgr65a_module_purchase M5·M6. pgr65a·pgr82·pgr83·pgr84·pgr85·w4_b_quote·pgr64_module_quote·w4_bs1_payment 는 verify 에 넣어 수정 없이 통과해야 한다"
verify: npx tsc --noEmit -p . && npm run typecheck:strict && npx vitest run src/server/billing && npx vitest run -c vitest.pg.config.mts tests/pg/pgr86_midterm_extras.test.ts tests/pg/pgr65a_module_purchase.test.ts tests/pg/pgr82_quote_extended.test.ts tests/pg/pgr83_paid_extras.test.ts tests/pg/pgr84_renewal_extras.test.ts tests/pg/pgr85_refund_restore.test.ts tests/pg/w4_b_quote.test.ts tests/pg/pgr64_module_quote.test.ts tests/pg/w4_bs1_payment.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && node scripts/harness/firebase-ratchet.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR86-MIDTERM — 기간 중간에 부가 옵션·추가 좌석 추가 구매

## 확정 사실 (원문 A:/lanes/_drafts/PGR86-MIDTERM/FACTS.md, 줄 번호는 aa23c7f3)

- quote.ts:45-47 일할이면 modules 필수(400). :49-60 모듈 분기: :50 `fullNew`(새 모듈 정가), :51 `recurringAmountKrw = fullNew`, :52 `if (input.prorate === true)`, :53 `loadProrationBasis(client, companyId, input.startsOn, input.endsOn, input.modules)`, :54-56 `fullPrev`(직전 모듈 정가), :57 `amountKrw = prorateAmountKrw(fullNew, fullPrev, basis.remainingDays, basis.totalDays)`, :59 일할 아니면 `amountKrw = fullNew`. :70 `perSeatPlan`, :71 `extrasKrw = priceAddons(...) + priceExtraSeats(...)`, :72 `amountKrw += extrasKrw`, :73-75 모듈이면 `recurringAmountKrw += extrasKrw`.
- moduleQuote.ts:89-100 `prorateAmountKrw` = `max(새 정가 - 직전 정가, 0) × 남은 일수 / 총 일수`(BigInt 내림). :102-158 `loadProrationBasis`: 회사 최신 구독이 ACTIVE·startsOn=오늘(KST)·endsOn=구독 ends_on 이어야 함(:120-128), 직전 상태 = 그 구독의 가장 최근 PAID 결제 `quote_snapshot`(:130-140, :139 에서 `snapshot` 변수), 보유 모듈을 빼면 400(:142-146), 새 모듈이 없으면 400 `'새로 추가하는 모듈이 없습니다'`(:148-151).
- quoteExtras.ts:30-32 일할(`input.prorate === true`)이면 couponCode·addons·extraSeats 중 무엇이 와도 400 `QUOTE_UNAVAILABLE`(`'일할 결제에는 아직 쓸 수 없는 항목입니다'`). :35-59 `priceAddons`, :61- `priceExtraSeats`(단가 = 설정 `billing.extra_seat_price`, 없으면 409 `EXTRA_SEATS_NOT_FOR_SALE`).
- PGR83 결제 확정은 스냅샷의 `extraSeats`·`addons` 로 entitlement 새 행을 넣는다: maxStaff `limit_value = plan maxStaff + extraSeats`, addon `limit_value = 수량`, `valid_to = endsOn 다음날 00:00 KST`. 좌석 한도는 유효한 행 중 `valid_from` 이 가장 늦은 1행만 본다 — 행끼리 더하지 않는다. **그래서 extraSeats·addons 는 '이번에 더 사는 수'가 아니라 '그 기간의 총수'다.** 옛 Firestore 경로도 총수였다.
- PGR84 자동갱신은 가장 최근 PAID 스냅샷의 addons·extraSeats 를 다음 기간에 싣는다 → 일할 결제 스냅샷에도 총수가 실려야 앞서 산 것이 갱신 때 사라지지 않는다.
- 옛 경로는 수량 줄이기를 409 `MIDTERM_DOWNGRADE` 로 막았다. 일할 쿠폰 허용 여부는 사장님 결정 전이라 이번에도 막는다.

## 할 일

### §0 실패하는 시험 먼저

`tests/pg/pgr86_midterm_extras.test.ts` 를 새로 만든다. 한 `describe` 안에서 아래 순서대로 **순차** 실행한다(T4~T7 은 T3 결과에 기댄다).

준비(beforeAll·beforeEach):
1. tests/pg/pgr65a_module_purchase.test.ts:1-63 을 그대로 따른다 — import 묶음, `vi.mock('@/server/outbound', ...)`, beforeAll(`initTestDb('pgr86_mid')`, `seedBillingForCompany`, `grantPayment`), afterAll, beforeEach(`portoneMock`), `makeWhReq`, `pay(body)` 도우미.
2. beforeAll 끝에 플래그·단가를 넣는다(tests/pg/pgr84_renewal_extras.test.ts:34 와 같은 문장): `INSERT INTO app.platform_setting (setting_key, value) VALUES ('billing.checkout_extended', 'true'::jsonb), ('billing.extra_seat_price', '5000'::jsonb) ON CONFLICT (setting_key) DO UPDATE SET value = excluded.value`.
3. beforeAll 끝에 기준 결제 1건: `await pay({ planVersionId: TEST_PLAN_VERSION_ID, seats: 1, startsOn: '2027-01-01', endsOn: '2027-01-31', modules: ['core', 'finance'] })`(pgr65a:102 와 같은 본문, 일할 아님) → 그 구독의 최근 PAID 스냅샷이 `modules: ['core','finance']`, extraSeats·addons 없음.
4. 그 뒤 pgr65a:145-147 처럼 `today`(KST)를 구하고 `UPDATE app.subscription SET starts_on = $1::date - 20, ends_on = $1::date + 9, status = 'ACTIVE' WHERE company_id = $2` → 총 30일, 남은 10일. `endsOn = today + 9`.
5. 공통 일할 입력 `P = { planVersionId: TEST_PLAN_VERSION_ID, seats: 1, startsOn: today, endsOn, modules: ['core', 'finance'], prorate: true }`. `fin2`·`fin3` 은 pgr65a:155-156 처럼 `calculateModuleQuote` 로 구한다. 부가 옵션 정가는 `priceAddons(client as any, { addon_bank: 2 })` 로 구한다(값을 숫자로 박지 마라). `prorate = modQuoteModule.prorateAmountKrw`.

| 순서·시험 이름 | 입력 | 기대 |
|---|---|---|
| T1 `'일할로 은행 2계좌를 더하면 부가 옵션 정가만 일할된다'` | `calculateQuote(client, A, { ...P, addons: { addon_bank: 2 } })` | `amountKrw === prorate(fin2 + bank2, fin2, 10, 30).toString()`, `addons` 가 `{ addon_bank: 2 }`, `recurringTotalKrw === ((fin2 + bank2) + (fin2 + bank2) * 1000n / 10000n).toString()` |
| T2 `'일할로 추가 좌석 3 은 15000 × 10/30'` | `{ ...P, extraSeats: 3, seats: 13 }` | `amountKrw === '5000'`, `extraSeats === 3`, `recurringTotalKrw === ((fin2 + 15000n) + (fin2 + 15000n) * 1000n / 10000n).toString()` |
| T3 `'일할 결제 확정 뒤 좌석 한도는 13, 기간 끝까지'` | `pay({ ...P, extraSeats: 3, seats: 13 })` | 웹훅 200. 회사 A `feature_code='maxStaff'` 이고 `cancelled_at IS NULL` 인 행 중 `valid_from` 최신 1행의 `limit_value::int === 13`, `valid_to::text` 가 `(($1::date + 1)::timestamp AT TIME ZONE 'Asia/Seoul')::text`(endsOn) 와 같다 |
| T4 `'추가 좌석을 줄이면 400'` | `{ ...P, extraSeats: 2, seats: 12 }` | `rejects.toMatchObject({ status: 400, code: 'QUOTE_UNAVAILABLE', message: '보유 항목을 줄여 일할 결제할 수 없습니다' })` |
| T5 `'보유한 추가 좌석을 빼고 보내도 400'` | `P`(extraSeats 없음) | T4 와 같은 400·메시지 |
| T6 `'모듈 추가와 보유 좌석을 같이 보내면 좌석 차액은 0'` | `{ ...P, modules: ['core','finance','scm'], extraSeats: 3, seats: 13 }` | `amountKrw === prorate(fin3, fin2, 10, 30).toString()` |
| T7 `'새로 더하는 것이 없으면 400'` | `{ ...P, extraSeats: 3, seats: 13 }` | `rejects.toMatchObject({ status: 400, code: 'QUOTE_UNAVAILABLE', message: '새로 추가하는 항목이 없습니다' })` |
| T8 `'일할 결제의 쿠폰은 계속 400'` | `{ ...P, addons: { addon_bank: 1 }, couponCode: 'ANY10' }` | `rejects.toMatchObject({ status: 400, code: 'QUOTE_UNAVAILABLE', message: '일할 결제에는 아직 쓸 수 없는 항목입니다' })` |
| T9 `'일할 결제 뒤 갱신 스냅샷에 총수가 남는다'` | T3 결제 행(`SELECT quote_snapshot FROM app.payment WHERE id = <T3 paymentId>`) | 스냅샷 `extraSeats === 3`, `prorate === true`, `recurringTotalKrw` 가 T2 의 `recurringTotalKrw` 와 같다 |

§1~§3 전에 돌려 실패 목록을 보고서에 적는다.

`src/server/billing/quoteExtras.test.ts`(`extendedInput` 은 :68-74, couponCode 없이 `extraSeats: 2` 만 있다):
- 기존 :83 의 **입력만** `{ ...extendedInput, couponCode: 'TEN10', prorate: true }` 로 바꾼다. `{ renewal: true }` 인자와 `.rejects.toMatchObject({ status: 400, code: 'QUOTE_UNAVAILABLE' })` 단언은 그대로 둔다(이 시험의 뜻 '갱신이어도 일할 거부는 남는다'를 쿠폰 기준으로 유지 — 일할 추가 좌석은 이번에 허용되므로 입력이 바뀌어야 한다). 보고서에 이 한 줄 변경과 이유를 적는다.
- 새 시험 `'일할이어도 부가 옵션·추가 좌석만 오면 통과한다'`: `client = { query: vi.fn().mockResolvedValue({ rows: [{ v: true }] }) }`, `assertExtendedAllowed(client as any, { ...extendedInput, prorate: true })` → `resolves.toBeUndefined()`.
- 새 시험 `'일할에 쿠폰이 오면 400'`: 같은 client, `{ ...extendedInput, couponCode: 'TEN10', prorate: true }`, opts 없음 → `rejects.toMatchObject({ status: 400, code: 'QUOTE_UNAVAILABLE' })`.

### §1 `src/server/billing/quoteExtras.ts`

1. :30 의 조건을 `input.prorate === true && input.couponCode !== undefined` 로 좁힌다(addons·extraSeats 는 일할 허용). 메시지·코드 그대로. 세 번째 인자 `opts?: { renewal?: boolean }` 와 :24-29 분기는 그대로 둔다.
2. `priceExtraSeats` 안의 단가 읽기(설정 `EXTRA_SEAT_PRICE_KEY` 조회와 정수 1~10,000,000 검사)를 `export async function extraSeatUnitPrice(client: PoolClient): Promise<bigint | null>` 로 뺀다 — 정수 1~10,000,000 이면 BigInt, 아니면 null. `priceExtraSeats` 는 이 함수를 부르고, null 이면 지금과 같은 409 `EXTRA_SEATS_NOT_FOR_SALE` 를 던진다(동작 동일).

### §2 `src/server/billing/modules/moduleQuote.ts`

`loadProrationBasis` 시그니처를 `(client, companyId, startsOn, endsOn, modules, addons?: QuoteAddons, extraSeats?: number)` 로 넓히고(QuoteAddons 는 `../types` 에서 import), 반환 타입에 `prevAddons: QuoteAddons; prevExtraSeats: number` 를 더한다.
- :139 `snapshot` 에서 `prevExtraSeats = Number.isInteger(snapshot?.extraSeats) && snapshot.extraSeats > 0 ? snapshot.extraSeats : 0`, `prevAddons` = `snapshot?.addons` 의 `addon_hometax`·`addon_bank` 중 양의 정수인 키만 담은 객체(없으면 `{}`).
- :142-146 보유 모듈 검사 바로 뒤에 감소 검사: `(extraSeats ?? 0) < prevExtraSeats` 이거나, `(['addon_hometax','addon_bank'] as const)` 의 키마다 `(addons?.[k] ?? 0) < (prevAddons[k] ?? 0)` 이면 `throw new HttpError(400, 'QUOTE_UNAVAILABLE', '보유 항목을 줄여 일할 결제할 수 없습니다')`.
- :148-151 새 항목 검사를 `hasNewModule || (extraSeats ?? 0) > prevExtraSeats || (['addon_hometax','addon_bank'] as const).some((k) => (addons?.[k] ?? 0) > (prevAddons[k] ?? 0))` 가 거짓일 때만 400 으로 넓히고 메시지를 `'새로 추가하는 항목이 없습니다'` 로 바꾼다. pgr65a M6(:189)은 `{ status: 400, code: 'QUOTE_UNAVAILABLE' }` 만 단언하므로 충돌하지 않는다.
- return 에 `prevAddons`, `prevExtraSeats` 를 더한다.

### §3 `src/server/billing/quote.ts`

1. :70-71 의 `perSeatPlan`·`extrasKrw` 계산 두 줄을 :49 `if (input.modules) {` **바로 위로** 옮긴다(식은 그대로).
2. :53 호출을 `loadProrationBasis(client, companyId, input.startsOn, input.endsOn, input.modules, input.addons, input.extraSeats)` 로 바꾼다.
3. :57 을 다음으로 바꾼다. `fullNew`·`fullPrev` 변수 자체와 :51 `recurringAmountKrw = fullNew` 는 **바꾸지 않는다**:
   - `const seatUnit = basis.prevExtraSeats > 0 ? await extraSeatUnitPrice(client) : 0n;` — `basis.prevExtraSeats > 0` 인데 null 이면 `throw new HttpError(409, 'EXTRA_SEATS_NOT_FOR_SALE', <priceExtraSeats 와 같은 메시지>)`.
   - `const prorateNew = fullNew + extrasKrw;`
   - `const proratePrev = fullPrev + (await priceAddons(client, basis.prevAddons)) + seatUnit * BigInt(basis.prevExtraSeats);`
   - `amountKrw = prorateAmountKrw(prorateNew, proratePrev, basis.remainingDays, basis.totalDays);`
4. :72 `amountKrw += extrasKrw` 를 `if (input.prorate !== true) amountKrw += extrasKrw;` 로 바꾼다(일할은 3번 식에 이미 들어 있다). :73-75 `recurringAmountKrw += extrasKrw` 는 그대로(일할이어도 다음 갱신 정가에 **한 번만**). T1·T2 의 `recurringTotalKrw` 단언이 이 한 번을 고정한다.
5. `priceExtraSeats` 안의 배정 인원 검사는 1번에서 옮긴 `extrasKrw` 계산에서 그대로 탄다.

### §4 보고서·커밋

`REPORT_PGR86-MIDTERM.md`: §0 실패 목록, 시험 이름별 결과, verify 꼬리 20줄, 바뀐 파일 줄 수, 남은 막음 표(① 일할 결제 쿠폰 — 사장님 결정 대기, quoteExtras.ts:30 ② 모듈 없는 플랜 구독의 기간 중간 좌석 구매 — 일할은 모듈 구독만, quote.ts:45 ③ 일할 결제 환불 — 0062 대로 청구서 VOID·구독 CANCELLED 라 그 기간 부가 옵션·좌석 entitlement 전체가 PGR85 에서 함께 닫힌다, 부분 환불 없음). 커밋 1개: `feat(billing): PGR86 기간 중간 부가 옵션·추가 좌석 일할 구매`.

## 허용

- moduleQuote.ts·quote.ts·quoteExtras.ts 의 import 줄 추가.
- 새 시험 파일 안의 도우미 함수.

## 금지

- extraSeats·addons 를 '이번에 더 사는 수(델타)' 로 해석하지 마라 — 총수다.
- 일할 결제에 쿠폰을 열지 마라(quoteExtras.ts:30 의 일할+couponCode 거부 유지, pgr82:339 가 지킨다).
- 부가 옵션·좌석 차액을 일할 식 밖에서 정가로 더하지 마라(이중 과금). `fullNew` 에 extras 를 더하지 마라(갱신 정가 이중).
- `prorateAmountKrw` 식(moduleQuote.ts:89-100)을 바꾸지 마라 — M5 가 고정한다.
- 기존 시험 단언을 고치거나 지우거나 skip 하지 마라. 예외는 quoteExtras.test.ts:83 의 입력 한 곳(§0, 단언은 그대로)뿐이다. 시험 값에 부가 옵션 단가를 숫자로 박지 마라(priceAddons 로 구한다).
- 하네스·시험은 포그라운드로만 돌린다. WSL PG 가 꺼져 있으면 `wsl -d Ubuntu -u root -- service postgresql start` 를 포그라운드로 한 번 부르고 다시 돌린다.
