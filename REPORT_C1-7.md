# REPORT C1-7 — 단가표 화면 계약 줄 표시 + 수주 연동 시험

## 1. 수정 파일 목록 (owns 대조)
- `src/components/sales/price-list/priceListRow.logic.ts` (신규, 순수 함수 `periodRowActions`)
- `src/components/sales/price-list/priceListRow.logic.test.ts` (신규, 단위 시험 6건)
- `src/components/sales/price-list/PriceListFrame.tsx` (수정, 계약 배지 및 재적용 문구 연동, +16줄)
- `src/services/sales/orderPricing.contract.test.ts` (신규, 수주 연동 시험 3건)
- `src/locales/ko.json` (수정, `contract.price_row.badge`, `contract.price_row.resumed` 추가)
- `src/locales/en.json` (수정, 2개 키 추가)
- `src/locales/ja.json` (수정, 2개 키 추가)
- `src/locales/zh.json` (수정, 2개 키 추가)
- `REPORT_C1-7.md` (신규)

## 2. verify 실제 실행 결과 (exit code 0)
- 명령: `cmd /c "node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/components/sales/price-list src/services/sales/orderPricing.contract.test.ts && npx vitest run src/components/sales/price-list src/services/sales && npm run check-i18n && node scripts/harness/line-guard.mjs"`
- exit code: 0
- verify 끝 10줄:
```text
[i18n-checker] Hardcoded Korean JSX count (651) within ratchet limit (697).
⚠️ [i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values:
  - src/components/common/BusinessCheckInput.tsx
  - src/components/common/MesWeatherWidget.tsx
  - src/components/common/OcrDocumentScannerModal.tsx
  - src/components/finance/CreditRiskAlarmBanner.tsx
  - src/components/PolicyModal.tsx
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 3. 처리하지 못한 항목
- 없음 (계획서 전 항목 완료)

## 4. 범위 밖이라 안 고친 발견 사항
- `src/hooks/sales/useClientPriceList.ts`의 `PricePeriodRow` 인터페이스에 C1-1에서 추가된 `contract_id`, `contract_no`, `resumed_by_contract` 타입 필드가 누락되어 있으나 owns 밖 파일이므로 수정하지 않고 `PriceListFrame.tsx`에서 `PeriodActionInput` 캐스팅으로 안전하게 연결함.
