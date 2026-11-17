# PGR86-MIDTERM 구현 보고서

## §0 구현 전 테스트 실패 목록 (Pre-implementation Failures)

구현 착수 전 §0 단계에서 작성/수정한 테스트를 사전 실행하여 검증 실패를 확인했습니다.

### 1. `src/server/billing/quoteExtras.test.ts` (1 failed / 7 total)
- `일할이어도 부가 옵션·추가 좌석만 오면 통과한다`: FAILED
  - 원인: `assertExtendedAllowed`가 `input.prorate === true`인 모든 경우에 대해 400 `QUOTE_UNAVAILABLE`('일할 결제에는 아직 쓸 수 없는 항목입니다')를 던짐.

### 2. `tests/pg/pgr86_midterm_extras.test.ts` (8 failed / 9 total)
- `일할로 은행 2계좌를 더하면 부가 옵션 정가만 일할된다`: FAILED (`HttpError: 400 QUOTE_UNAVAILABLE`)
- `일할로 추가 좌석 3 은 15000 × 10/30`: FAILED (`HttpError: 400 QUOTE_UNAVAILABLE`)
- `일할 결제 확정 뒤 좌석 한도는 13, 기간 끝까지`: FAILED (`AssertionError: expected 400 to be 200`)
- `추가 좌석을 줄이면 400`: FAILED (예상 메시지 '보유 항목을 줄여 일할 결제할 수 없습니다' 대신 '일할 결제에는 아직 쓸 수 없는 항목입니다' 수신)
- `보유한 추가 좌석을 빼고 보내도 400`: FAILED (예상 메시지 '보유 항목을 줄여 일할 결제할 수 없습니다' 대신 '새로 추가하는 모듈이 없습니다' 수신)
- `모듈 추가와 보유 좌석을 같이 보내면 좌석 차액은 0`: FAILED (`HttpError: 400 QUOTE_UNAVAILABLE`)
- `새로 더하는 것이 없으면 400`: FAILED (예상 메시지 '새로 추가하는 항목이 없습니다' 대신 '일할 결제에는 아직 쓸 수 없는 항목입니다' 수신)
- `일할 결제 뒤 갱신 스냅샷에 총수가 남는다`: FAILED (T3 결제 실패에 따른 후속 실패)
- (참고: `일할 결제의 쿠폰은 계속 400` 1건만 정상 거부되어 PASS)

---

## 시험 이름별 최종 결과 (Post-implementation Results)

구현 후 verify에 포함된 모든 테스트가 100% PASS 하였습니다.

### 1. `src/server/billing/quoteExtras.test.ts` (7 passed / 7 total)
- `hasExtendedFields: 새 필드 하나라도 있으면 true, 없으면 false`: PASS
- `assertExtendedAllowed: 플래그 false 면 CHECKOUT_FIELD_NOT_ENABLED, 새 필드 없으면 query 0회`: PASS
- `priceAddons: 설정 9000 이면 은행 2계좌 18000n, 설정 범위 밖이면 카탈로그 가격`: PASS
- `priceExtraSeats: 단가 설정 없으면 409 EXTRA_SEATS_NOT_FOR_SALE, maxStaff null 이면 400`: PASS
- `assertExtendedAllowed: renewal 이면 플래그를 읽지 않는다`: PASS
  - *비고*: :83 입력을 `{ ...extendedInput, couponCode: 'TEN10', prorate: true }`로 변경. '갱신이어도 일할 거부는 남는다'는 본래 의도를 쿠폰 기준으로 유지(일할 추가 좌석은 이번에 허용되므로).
- `일할이어도 부가 옵션·추가 좌석만 오면 통과한다`: PASS
- `일할에 쿠폰이 오면 400`: PASS

### 2. `tests/pg/pgr86_midterm_extras.test.ts` (9 passed / 9 total)
- `일할로 은행 2계좌를 더하면 부가 옵션 정가만 일할된다`: PASS
- `일할로 추가 좌석 3 은 15000 × 10/30`: PASS
- `일할 결제 확정 뒤 좌석 한도는 13, 기간 끝까지`: PASS
- `추가 좌석을 줄이면 400`: PASS
- `보유한 추가 좌석을 빼고 보내도 400`: PASS
- `모듈 추가와 보유 좌석을 같이 보내면 좌석 차액은 0`: PASS
- `새로 더하는 것이 없으면 400`: PASS
- `일할 결제의 쿠폰은 계속 400`: PASS
- `일할 결제 뒤 갱신 스냅샷에 총수가 남는다`: PASS

### 3. 기존 연관 통합 테스트 (8개 스위트, 85 passed / 85 total)
- `tests/pg/pgr65a_module_purchase.test.ts`: PASS (6 tests)
- `tests/pg/pgr82_quote_extended.test.ts`: PASS (14 tests)
- `tests/pg/pgr83_paid_extras.test.ts`: PASS (15 tests)
- `tests/pg/pgr84_renewal_extras.test.ts`: PASS (10 tests)
- `tests/pg/pgr85_refund_restore.test.ts`: PASS (12 tests)
- `tests/pg/w4_b_quote.test.ts`: PASS (7 tests)
- `tests/pg/pgr64_module_quote.test.ts`: PASS (7 tests)
- `tests/pg/w4_bs1_payment.test.ts`: PASS (5 tests)

---

## verify 실행 결과 (Tail Output)

```text
 RUN  v4.1.12 A:/lanes/pgr86-midterm


 Test Files  3 passed (3)
      Tests  17 passed (17)
   Start at  06:18:50
   Duration  372ms (transform 148ms, setup 0ms, import 249ms, tests 22ms, environment 0ms)


 RUN  v4.1.12 A:/lanes/pgr86-midterm


 Test Files  9 passed (9)
      Tests  85 passed (85)
   Start at  06:18:52
   Duration  28.77s (transform 930ms, setup 0ms, import 5.46s, tests 21.15s, environment 1ms)

[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[Firebase Ratchet] PASS: Firebase import 파일 수 833개 (기준선: 902개)
[Firebase Ratchet] INFO: 기준선을 낮출 수 있습니다: 현재 833 < 기준선 902

> my-db@1.0.0 lint
> node scripts/harness/lint-flat.mjs

[lint-flat] errors=0 warnings=220 max=220
```

---

## 바뀐 파일 줄 수 (Line Counts)

| 파일 | 줄 수 (Lines) | 비고 |
|---|---|---|
| `src/server/billing/quote.ts` | 154 | 200줄 래칫 준수 |
| `src/server/billing/quoteExtras.ts` | 147 | 200줄 래칫 준수 |
| `src/server/billing/quoteExtras.test.ts` | 119 | 단위 테스트 |
| `src/server/billing/modules/moduleQuote.ts` | 196 | 200줄 래칫 준수 |
| `tests/pg/pgr86_midterm_extras.test.ts` | 264 | 신규 통합 테스트 |
| `REPORT_PGR86-MIDTERM.md` | - | 본 보고서 |

---

## 남은 막음 표 (Remaining Blocks)

| 번호 | 항목 | 위치 | 사유 및 동작 |
|---|---|---|---|
| ① | 일할 결제 쿠폰 차단 | `src/server/billing/quoteExtras.ts:30` | 사장님 결정 대기 상태로 일할 결제(`prorate: true`) 시 `couponCode`가 존재하면 400 `QUOTE_UNAVAILABLE` 거부 유지 |
| ② | 모듈 없는 플랜의 기간 중간 좌석 구매 | `src/server/billing/quote.ts:45` | 일할 결제는 모듈 구독 플랜만 지원 (`!input.modules` 시 400 거부) |
| ③ | 일할 결제 부분 환불 미지원 | `ADR 0062` / `PGR85` | 0062 정책에 따라 청구서 VOID 및 구독 CANCELLED 시 해당 기간 부가 옵션·좌석 entitlement 전체가 함께 닫히며 부분 환불은 지원하지 않음 |
