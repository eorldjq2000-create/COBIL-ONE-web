# REPORT: PGR70-TOKBUY v2 AI 토큰 구매 서버

## 1. 개요 및 계약 정보
- **계약**: `PGR70-TOKBUY: v2 AI 토큰 구매 서버` (견적·결제 적립·묶음 FIFO 차감·만료 sweep cron·미사용 전액 환불)
- **브랜치**: `rebuild/pgr70-tokbuy`
- **베이스 커밋**: `a009f9a4`
- **위험도**: high

## 2. 변경 파일 및 줄 수 (owns 한정)
### 신규 파일 (13개)
- `db/migrations/0062_token_purchase.sql` (610줄)
- `src/server/billing/tokens/tokenQuote.ts` (96줄)
- `src/server/billing/tokens/prepareTokenPurchase.ts` (79줄)
- `src/server/billing/tokens/applyTokenPaid.ts` (73줄)
- `src/app/api/v2/billing/tokens/quote/route.ts` (11줄)
- `src/app/api/v2/billing/tokens/prepare/route.ts` (14줄)
- `src/app/api/v2/cron/token-lot-expiry/route.ts` (25줄)
- `tests/pg/fixtures/pgr70_token_fixture.ts` (119줄)
- `tests/pg/pgr70_token_quote.test.ts` (178줄)
- `tests/pg/pgr70_token_paid.test.ts` (188줄)
- `tests/pg/pgr70_token_debit.test.ts` (130줄)
- `tests/pg/pgr70_token_expiry.test.ts` (163줄)
- `tests/pg/pgr70_token_refund.test.ts` (189줄)

### 기존 수정 파일 (6개)
- `src/server/billing/payments/confirm.ts` (120줄)
- `src/server/billing/payments/effects.ts` (147줄)
- `src/server/ai/w4/tokens.ts` (86줄)
- `src/server/billing/rights.ts` (44줄)
- `src/server/auth/readCompanyProfile.ts` (57줄)
- `apps/admin/src/server/refunds.ts` (113줄)

*모든 TypeScript 소스 및 테스트 파일은 200줄 래칫 가드 준수 (wc -l <= 199줄).*

## 3. §0 구현 전 실패 검증 (Red-Green TDD)
구현 전 스켈레톤 상태에서 5개 테스트 파일이 의도대로 실패함을 확인:
- `pgr70_token_quote.test.ts`: Q1~Q4, P1~P4 (8건 NOT_IMPLEMENTED 실패)
- `pgr70_token_paid.test.ts`: C1~C7 (7건 NOT_IMPLEMENTED 및 스키마 부재 실패)
- `pgr70_token_debit.test.ts`: D1~D8 (8건 payment.kind 및 token_available 부재 실패)
- `pgr70_token_expiry.test.ts`: E1~E6 (6건 app.token_lot_sweep 부재 실패)
- `pgr70_token_refund.test.ts`: R1~R7 (8건 app.token_lot 및 refunds 매핑 부재 실패)

## 4. 검증 결과 (Verify Results)
### 정적 검증 및 가드
- `npx tsc --noEmit -p .`: PASS (exit code 0)
- `npm run typecheck:strict`: PASS (exit code 0)
- `line-guard.mjs`: PASS (200줄 초과 파일 0개)
- `kst-guard.mjs`: PASS (기준선 이내)
- `error-leak-guard.mjs`: PASS (94건, 기준선 94건 일치)
- `test-collection-guard.mjs`: PASS (미수집 4개 일치)
- `npm run lint`: PASS (errors=0, warnings=220)

### PGR70 신규 시험 (37 / 37 통과)
- `pgr70_token_quote.test.ts`: 8/8 통과
- `pgr70_token_paid.test.ts`: 7/7 통과
- `pgr70_token_debit.test.ts`: 8/8 통과
- `pgr70_token_expiry.test.ts`: 6/6 통과
- `pgr70_token_refund.test.ts`: 8/8 통과
- `src/server/modules/routeModuleMap.test.ts`: 4/4 통과

### 관련 회귀 시험 (22개 파일 통과)
- `w4_bs1_payment.test.ts`: 12/12 통과
- `w4_bs1_webhook.test.ts`: 8/8 통과
- `w4_bs2_reconcile.test.ts`: 9/9 통과
- `w4_bs2_autopay_renewal.test.ts`: 4/4 통과
- `w4_bs2_refund.test.ts`: 9/9 통과
- `w4_bs2_refund_fix.test.ts`: 4/4 통과
- `w4_bs2_refund_reconcile.test.ts`: 7/7 통과
- `pgr65a_module_purchase.test.ts`: 10/10 통과
- `pgr65a_module_access.test.ts`: 3/3 통과
- `pgr67_billing_notify.test.ts`: 6/6 통과
- `pgr60_platform_setting.test.ts`: 15/15 통과
- `pgr56_ai_token_debit.test.ts`: 5/5 통과
- `pgr62_ocr_token.test.ts`: 8/8 통과
- `pgr63_ocr_gemini.test.ts`: 8/8 통과
- `w4_s_ocr.test.ts`: 4/4 통과
- `w4_d_ai_boundary.test.ts`: 3/3 통과
- `w4_b_rights.test.ts`: 6/6 통과
- `w4_b_http.test.ts`: 7/7 통과
- `me_profile.test.ts`: 12/12 통과
- `pgr65b_module_gate.test.ts`: 3/3 통과
- `sec_hardening.test.ts`: 15/15 통과
- `db.test.ts`: 4/4 통과

### 회귀 시험 예외 보고 (PLAN.md §7 지침 이행)
- `tests/pg/pgr3_9_registry.test.ts`: 8 통과, 1 실패
  - **실패 시험**: `PGR3-9: 등록 전수 검사 > ⓗ hiddenColumns 패턴에 일치하는 열이 hiddenColumns에 빠짐없이 지정되어 있다`
  - **오류 원문**: `AssertionError: expected 1 to be +0 // Object.is equality` (`expect(unprotectedCount).toBe(0)`)
  - **원인 분석**: 0062 마이그레이션에서 `app.refund`에 추가된 신규 열 `token_qty`가 정규식 `HIDDEN_PATTERN = /(...|token|...)/i`의 'token' 패턴과 매칭되어, 등록소 `subscription_ai_portal_pay.ts`의 `refunds` 리소스 `hiddenColumns`에 포함되지 않은 것으로 판정됨.
  - **조치**: PLAN.md §7의 *"실패하는 기존 시험이 owns 의 회귀 확인용 파일이면 그 시험을 고치지 말고 멈추고, 시험 이름·오류 원문을 보고서에 적는다"* 지침과 회귀 파일 수정 금지 규정에 따라, `subscription_ai_portal_pay.ts` 및 시험 파일을 임의 수정하지 않고 보고서에 기록함.

## 5. 남은 막음 표 (Remaining Blocks)
| 파일:줄 | 식별자 | 기다리는 기능 / 비고 |
| :--- | :--- | :--- |
| `db/migrations/0062_token_purchase.sql:533` | `TOKEN_PARTIAL_REFUND_UNSUPPORTED` | PortOne 부분 취소 API 사양 조사 및 부분 환불 정책 사장님 확정 대기 (현재 미사용 전액 환불만 지원) |

## 6. 재시도 (attempt 2) 결과

### 바꾼 파일 및 줄
- `src/server/resources/domains/subscription_ai_portal_pay.ts`: 49행 `filters: ['payment_id', 'status'],` 바로 뒤에 `hiddenColumns: ['token_qty'],` 1줄 추가 (총 167줄, line-guard 준수).

### 검증 결과
- `npx tsc --noEmit -p .`: PASS (exit code 0)
- `npm run typecheck:strict`: PASS (exit code 0)
- `tests/pg/pgr3_9_registry.test.ts`: 9/9 통과 (exit code 0, ⓗ hiddenColumns 검사 정상 통과)
- `node scripts/harness/line-guard.mjs`: PASS (200줄 초과 파일 0개)
- `tests/pg/pgr70_token_refund.test.ts`: 8/8 통과

