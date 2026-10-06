# C7 TAX-PRICE 작업 보고서 (REPORT_TAXPRICE.md)

## 1. 설계 대비 구현 표

| 구분 | 설계 요구사항 | 구현 상태 | 비고 / 세부 내용 |
|---|---|---|---|
| 카드 15 A | 순수 함수 `computeAmendedTaxInvoice` (사유 3종 × 과세유형 전환 분기) | 구현 | 1호(환입), 2호(계약해제), 3호(공급가액 증감) 정규화 및 작성일/비고란/공급가액/세액 부호 계산 완료 |
| 카드 15 A | 세액 절사 (`vatOf(|공급가|)`) | 구현 | `src/lib/sales/orderAmounts.ts`의 `vatOf` 공용 절사 함수 연동 |
| 카드 15 A | 유효성 검증 오류 객체 반환 | 구현 | 사유일 < 당초 작성일(`EVENT_DATE_BEFORE_ORIGINAL`), 미래 날짜(`FUTURE_DATE`), 0원(`ZERO_AMOUNT`), 날짜/사유 형식 오류 객체 반환 |
| 카드 15 A | `AmendedTaxInvoiceGuide.tsx` 계산기 & 외부 발급 안내 UI | 구현 | 계산 결과 표시, 클립보드 복사, 홈택스 외부 발급 정직 표시 및 안내 모달 구현 (152줄) |
| 카드 15 A | 반품 결과 화면 연동 (`SalesReturnResult.tsx`) | 구현 | 1호 환입, 출하일 당초 작성일 프리셋 및 '수정세금계산서 발급 안내' 버튼 배선 |
| 카드 15 A | 세금계산서 목록 연동 (`VatInvoicesTable.tsx`) | 구현 | 매출 세금계산서 행에 '수정 안내' 버튼 추가 및 클릭 시 가이드 모달 연결 |
| 카드 17 A | 할인율 환산 끝전 절사 (`clientPrice.ts`) | 구현 | `Math.round`에서 `Math.floor`(원 미만 절사)로 변경 |
| 카드 17 A | 환산 근거 메모 자동 기입 (`PriceForm.tsx`) | 구현 | 메모 미입력 시 `기준가 {X}원 -{N}% → {Y}원 (등록 시점 환산)` 자동 기입 |
| 카드 17 A | 사후 리베이트 분리 안내 문구 (`PriceForm.tsx`) | 구현 | 단가 입력란 아래 `사후 리베이트·장려금은 단가표가 아니라 별도 정산으로 처리하세요` 문구 배치 |
| 카드 17 A | 끝전 절사 경계 테스트 (`clientPrice.floor.test.ts`) | 구현 | 9,999 × 0.9 = 8,999원 등 경계 케이스 및 근거 메모 테스트 작성 (48줄) |
| 공통 | 다국어(i18n) 자동 적용 | 구현 | ko, en, ja, zh 4개 언어 사전 등록 및 check-i18n 검증 완료 |
| 공통 | 파일 200줄 래칫 준수 | 구현 | `amendedTaxInvoice.ts`(148줄), `AmendedTaxInvoiceGuide.tsx`(152줄), `amendedTaxInvoice.test.ts`(169줄) 등 전 파일 200줄 이하 유지 |

## 2. 바꾼 기존 단언

- `src/lib/sales/clientPrice.test.ts` (56행):
  - 기존: `expect(calculateDiscountedPrice(333, 10)).toBe(300); // 333 * 0.9 = 299.7 -> 300`
  - 변경: `expect(calculateDiscountedPrice(333, 10)).toBe(299); // 333 * 0.9 = 299.7 -> 299`
  - 사유: 설계 카드 17 A에 따른 할인 환산 끝전의 공용 금액 절사(`Math.floor`) 표준화.
  - 이외 기존 단언 삭제 또는 약화 없음.

## 3. verify 결과 (끝 10줄)

```text
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (7) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (96) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (668) within ratchet limit (697).
⚠️ [i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values:
  - src/components/common/BusinessCheckInput.tsx
  - src/components/common/MesWeatherWidget.tsx
  - src/components/common/OcrDocumentScannerModal.tsx
  - src/components/finance/CreditRiskAlarmBanner.tsx
  - src/components/PolicyModal.tsx
✅ [i18n-checker] All i18n checks passed cleanly!
```
- verify 전체 명령 exit code: 0
