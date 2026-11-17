# PGR82-QUOTEEXT 구현 보고서

## 1. 개요
- **목적**: v2 견적·결제 준비 입력에 쿠폰 코드(`couponCode`), 부가 옵션(`addons`), 추가 좌석(`extraSeats`)을 수신하여 서버가 금액을 계산하도록 확장.
- **안전 제어**: 서버 플랫폼 설정 플래그 `billing.checkout_extended`가 켜지기 전까지는 새 필드를 400 `CHECKOUT_FIELD_NOT_ENABLED`로 안전하게 거부. 일할 결제(`prorate: true`) 시 새 필드는 400 `QUOTE_UNAVAILABLE`로 차단.

---

## 2. §0 사전 실패 검증 기록
구현 전 `tests/pg/pgr82_quote_extended.test.ts`를 선행 작성하고 실행하여 실패를 확인:
- **실행 명령**: `npx vitest run -c vitest.pg.config.mts tests/pg/pgr82_quote_extended.test.ts`
- **결과**: `15 failed | 2 passed (17 tests)`
- **실패 원인**:
  - `quoteInputSchema`가 `.strict()` 상태이므로 새 필드(`couponCode`, `addons`, `extraSeats`)가 인식되지 않아 `VALIDATION_ERROR` 발생.
  - 플래그 검증 및 `calculateQuote` 내 금액 계산, 좌석 한도 계산, 쿠폰 계산 로직 미구현.

---

## 3. 변경 파일 및 소유권 (Only owns)
| 파일 경로 | 작업 내용 | 라인 수 (200줄 래칫 준수) |
|---|---|---|
| `src/server/billing/schemas.ts` | `quoteInputSchema`에 `couponCode`, `addons`, `extraSeats` 스키마 추가 (12~14행) | 39줄 |
| `src/server/billing/types.ts` | `QuoteAddons` 인터페이스 정의 (20~23행), `QuoteInput` 및 `QuoteOutput` 확장 필드 추가 | 85줄 |
| `src/server/billing/quoteExtras.ts` | 6대 함수 및 상수 모듈화 (`CHECKOUT_EXTENDED_KEY`, `EXTRA_SEAT_PRICE_KEY`, `hasExtendedFields`, `assertExtendedAllowed`, `priceAddons`, `priceExtraSeats`, `applyCoupon`) | 137줄 |
| `src/server/billing/quote.ts` | 플래그 검사(`assertExtendedAllowed`), 좌석 상한(`maxStaff + extraSeats`), 부가옵션/추가좌석 계산, 쿠폰 적용, 출력 필드 추가 | 132줄 |
| `src/server/billing/quoteExtras.test.ts` | 단위 시험 E1~E4 구현 | 63줄 |
| `tests/pg/pgr82_quote_extended.test.ts` | 통합 시험 Q1~Q17 구현 | 457줄 |
| `REPORT_PGR82-QUOTEEXT.md` | 본 보고서 작성 | - |

---

## 4. 검증 결과 및 테스트 수치

### 4.1. TypeScript 검증
- `npx tsc --noEmit -p .`: exit 0
- `npm run typecheck:strict`: exit 0

### 4.2. 단위 시험 (`src/server/billing`)
- `npx vitest run src/server/billing`:
  - `src/server/billing/quoteExtras.test.ts`: 4 passed (E1, E2, E3, E4)
  - 총 2개 파일, 10개 테스트 전체 통과 (exit 0)

### 4.3. PG 통합 시험군
- `npx vitest run -c vitest.pg.config.mts ...`:
  - `tests/pg/pgr82_quote_extended.test.ts`: 17 passed (Q1~Q17)
  - `tests/pg/w4_b_quote.test.ts`: 통과 (키 9개 단언 불변 검증)
  - `tests/pg/w4_b_http.test.ts`: 통과
  - `tests/pg/pgr64_module_quote.test.ts`: 통과
  - `tests/pg/pgr65a_module_purchase.test.ts`: 통과
  - `tests/pg/pgr65a_module_access.test.ts`: 통과
  - `tests/pg/pgr79_supersede.test.ts`: 통과
  - `tests/pg/w4_bs1_payment.test.ts`: 통과
  - `tests/pg/w4_bs1_webhook.test.ts`: 통과
  - `tests/pg/w4_bs2_autopay_renewal.test.ts`: 통과
  - `tests/pg/w4_bs2_reconcile.test.ts`: 통과
  - `tests/pg/w4_bs2_refund.test.ts`: 통과
  - `tests/pg/w4_bs2_refund_fix.test.ts`: 통과
  - `tests/pg/w4_bs2_refund_reconcile.test.ts`: 통과
  - `tests/pg/pgr81_coupon_store.test.ts`: 통과
  - **합계**: 15개 테스트 파일, 129개 테스트 전체 통과 (Duration: 56.19s, exit 0)

### 4.4. 정적 분석 및 보안 가드
- `node scripts/harness/line-guard.mjs`: 200줄 초과 0개 (PASS)
- `node scripts/harness/error-leak-guard.mjs`: 에러 원문 노출 매치 94건 (기준선 94) (PASS)
- `node scripts/harness/kst-guard.mjs`: PASS
- `npm run lint`: errors=0 (PASS)

---

## 5. 남은 막음 표 (Remaining Guard Blocks)
| 파일 및 라인 | 차단 동작 | 반환 에러 코드 / 상태 | 대기 중인 후속 작업 |
|---|---|---|---|
| `src/server/billing/quoteExtras.ts:25` | `input.prorate === true` 시 새 필드 차단 | 400 `QUOTE_UNAVAILABLE` | PGR86 (일할 결제에 확장 필드 지원 조각) |
| DB / `platform_setting` | `billing.checkout_extended` 기본 비활성 | 400 `CHECKOUT_FIELD_NOT_ENABLED` | PGR83(결제 확정 시 쿠폰 사용 기록) 선행 병합 및 PGR88(화면 연동·플래그 롤아웃) |
