# REPORT: PGR84-RENEWEXTRAS

## 1. 개요
- 자동갱신(`renewDueSubscriptions`) 실행 시 직전 PAID 결제의 견적 스냅샷(`quote_snapshot`)에 포함된 부가 옵션(`addons`) 및 추가 좌석(`extraSeats`)을 다음 기간 견적에 그대로 전달하여 갱신 결제 및 권한(`entitlement`)이 연속 유지되도록 개선함.
- 쿠폰(`couponCode`)은 갱신 시 실리지 않으며 정가로 갱신됨.
- 판매 플래그(`billing.checkout_extended`)가 사후에 비활성화되더라도 이미 결제하여 사용 중인 구독의 자동갱신은 차단되지 않도록 `assertExtendedAllowed` 및 `calculateQuote`에 `{ renewal: true }` 옵션을 추가함.

---

## 2. §0 첫 실행 실패 내역 (Before Implementation)

### 2.1 `src/server/billing/quoteExtras.test.ts`
- **테스트**: `assertExtendedAllowed: renewal 이면 플래그를 읽지 않는다` (E5)
- **실패 원인**: `assertExtendedAllowed`에 `opts` 인자가 없어 플래그 검사를 무조건 수행하여 `TypeError: Cannot read properties of undefined (reading 'rows')` 발생 (mock client query 호출됨).

### 2.2 `tests/pg/pgr84_renewal_extras.test.ts`
- **R1** (`갱신 결제는 지난 결제의 부가 옵션·추가 좌석을 그대로 싣는다`):
  - 실패: `renewed = 0` (기대값 `1`)
  - 원인: `renewal.ts`가 `calculateQuote`에 `extraSeats`를 넘기지 않아 좌석 수(13)가 플랜 기본 좌석(10)을 초과하여 `QUOTE_UNAVAILABLE` 에러 발생.
- **R3** (`판매 플래그가 꺼져도 이미 산 항목의 갱신은 된다`):
  - 실패: `renewed = 0` (기대값 `1`)
  - 원인: `billing.checkout_extended` 플래그가 false인 상태에서 `assertExtendedAllowed`가 `CHECKOUT_FIELD_NOT_ENABLED` 예외를 던져 갱신 루프에서 에러로 잡힘.
- **R4** (`추가 좌석 단가가 오르면 갱신을 건너뛰고 가격 인상 알림`):
  - 실패: `skipped = 0` (기대값 `1`)
  - 원인: `extraSeats`가 전달되지 않아 단가 인상 비교 전에 `QUOTE_UNAVAILABLE` 발생.

---

## 3. 시험 이름별 최종 결과 (After Implementation)

| 파일 | 시험 이름 | 결과 |
|---|---|---|
| `quoteExtras.test.ts` | E1 `hasExtendedFields: 새 필드 하나라도 있으면 true, 없으면 false` | PASS |
| `quoteExtras.test.ts` | E2 `assertExtendedAllowed: 플래그 false 면 CHECKOUT_FIELD_NOT_ENABLED, 새 필드 없으면 query 0회` | PASS |
| `quoteExtras.test.ts` | E3 `priceAddons: 설정 9000 이면 은행 2계좌 18000n, 설정 범위 밖이면 카탈로그 가격` | PASS |
| `quoteExtras.test.ts` | E4 `priceExtraSeats: 단가 설정 없으면 409 EXTRA_SEATS_NOT_FOR_SALE, maxStaff null 이면 400` | PASS |
| `quoteExtras.test.ts` | E5 `assertExtendedAllowed: renewal 이면 플래그를 읽지 않는다` | PASS |
| `pgr84_renewal_extras.test.ts` | R1 `갱신 결제는 지난 결제의 부가 옵션·추가 좌석을 그대로 싣는다` | PASS |
| `pgr84_renewal_extras.test.ts` | R2 `첫 결제 쿠폰은 갱신에 실리지 않고, 정가로 갱신된다` | PASS |
| `pgr84_renewal_extras.test.ts` | R3 `판매 플래그가 꺼져도 이미 산 항목의 갱신은 된다` | PASS |
| `pgr84_renewal_extras.test.ts` | R4 `추가 좌석 단가가 오르면 갱신을 건너뛰고 가격 인상 알림` | PASS |
| `pgr84_renewal_extras.test.ts` | R5 `새 필드 없는 갱신은 그대로` | PASS |

---

## 4. 바꾼 파일 줄 수 (`wc -l` / Line Guard 200줄 기준)

| 파일 경로 | 줄 수 | 판정 |
|---|---|---|
| `src/server/billing/autopay/renewal.ts` | 181줄 | PASS (<200) |
| `src/server/billing/quote.ts` | 133줄 | PASS (<200) |
| `src/server/billing/quoteExtras.ts` | 139줄 | PASS (<200) |
| `src/server/billing/quoteExtras.test.ts` | 86줄 | PASS (<200) |
| `tests/pg/pgr84_renewal_extras.test.ts` | 177줄 | PASS (<200) |

---

## 5. 검증 실행 꼬리 (Verification Output Tail)

```
$ npx tsc --noEmit -p .
(exit code: 0)

$ npm run typecheck:strict
> my-db@1.0.0 typecheck:strict
> tsc --noEmit -p tsconfig.strict.json
(exit code: 0)

$ npx vitest run src/server/billing
Test Files  3 passed (3)
     Tests  15 passed (15)
(exit code: 0)

$ npx vitest run -c vitest.pg.config.mts tests/pg/pgr84_renewal_extras.test.ts tests/pg/w4_bs2_autopay_renewal.test.ts tests/pg/pgr83_paid_extras.test.ts tests/pg/pgr82_quote_extended.test.ts tests/pg/w4_b_quote.test.ts
Test Files  5 passed (5)
     Tests  43 passed (43)
(exit code: 0)

$ node scripts/harness/line-guard.mjs
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
(exit code: 0)

$ node scripts/harness/error-leak-guard.mjs
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
(exit code: 0)

$ node scripts/harness/firebase-ratchet.mjs
[Firebase Ratchet] PASS: Firebase import 파일 수 833개 (기준선: 902개)
(exit code: 0)

$ npm run lint
> my-db@1.0.0 lint
> node scripts/harness/lint-flat.mjs
[lint-flat] errors=0 warnings=220 max=220
(exit code: 0)
```

---

## 6. 남은 막음 표 (Remaining Blockers)

| 파일:줄 | 기다리는 기능 / 사유 |
|---|---|
| `src/server/billing/autopay/renewal.ts:72-78` | RECURRING 쿠폰의 자동갱신 적용 여부 — 현재는 사장님 의사결정 대기 상태로 정가 갱신 유지 중 |
