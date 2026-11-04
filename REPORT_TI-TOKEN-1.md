# REPORT_TI-TOKEN-1

## 1. 구현 요약
- **기본 요금 및 단가 모듈 (`src/lib/billing/pricingDefaults.ts`)**:
  - `addon_hometax_monthly: 40000` (원가 30,000원)
  - `addon_bank_monthly_per_account: 7000` (원가 5,000원)
  - `tax_invoice_tokens_per_issue: 200` (원가 200원)
  - 정가/최대할인가 원화 환산 헬퍼 및 원가 미만 경고 판별 함수 구현.
- **세금계산서 토큰 소비 서비스 (`src/services/tokens/tokenConsumers.ts`)**:
  - `checkTaxInvoiceTokenBalance`: 발행 전 잔액 사전 검증.
  - `consumeTaxInvoiceTokens`: 발행 성공 시 멱등키(`tax-inv-${invoiceId}-attempt-${attempt}`) 기반 트랜잭션 차감.
- **발행 및 수정발행 플로우 결합 (`src/lib/finance/taxInvoice/issueFlow/`)**:
  - `errors.ts`: `INSUFFICIENT_TOKENS` 에러 (HTTP 409 Conflict) 정의.
  - `issueService.ts`: 발행 직전 토큰 잔액 검사(부족 시 409 즉시 반환), 팝빌 발행 확정(`ISSUED`) 시에만 1회 차감. 실패·대기 시 0회 차감.
  - `modifyService.ts`: 수정세금계산서 발행 시에도 동일한 잔액 사전 검사 및 성공 시 1회 차감 적용.
  - 취소/폐기 시 토큰 환불/추가 차감 없음(0).
- **어드민 요금 설정 연동 (`apps/admin/`)**:
  - 건당 필요 토큰 수(기본 200개) 입력 및 토큰 1개당 단가(1.5원) 기준 원화 환산 표시.
  - 최대 30% 할인 적용 시 원가(200원) 미만 하락 시 붉은색 경고 메시지 표시.

## 2. 변경 파일 목록 (owns 준수)
- `src/lib/billing/pricingDefaults.ts` (76 lines)
- `src/services/tokens/tokenConsumers.ts` (107 lines)
- `src/services/tokens/taxInvoiceToken.test.ts` (164 lines)
- `src/lib/finance/taxInvoice/issueFlow/errors.ts` (100 lines)
- `src/lib/finance/taxInvoice/issueFlow/issueService.ts` (149 lines)
- `src/lib/finance/taxInvoice/issueFlow/modifyService.ts` (161 lines)
- `apps/admin/src/app/api/admin/pricing/route.ts` (174 lines)
- `apps/admin/src/components/settings/AdminPricingSection.tsx` (166 lines)

## 3. 검증 결과 (`taxInvoiceToken.test.ts` 6개 시나리오 100% 통과)
1. **발행 성공 시 토큰 200개 정확히 1회 차감**: 통과
2. **동일 멱등키 재시도 시 중복 차감 방지 (1회만 차감)**: 통과
3. **발행 실패 시 토큰 차감 0회 (잔액 100% 보존)**: 통과
4. **잔액 부족 시 409 INSUFFICIENT_TOKENS 거부 및 발행 차단**: 통과
5. **수정발행 성공 시 정상 차감**: 통과
6. **발행 취소 시 토큰 환불 또는 추가 차감 없음 (0회 변동)**: 통과

- `line-guard.mjs`: **PASS (모든 파일 <= 174 lines)**
- `kst-guard.mjs`: **PASS**
- `error-leak-guard.mjs`: **PASS**
- ESLint: **PASS (0 warnings)**
