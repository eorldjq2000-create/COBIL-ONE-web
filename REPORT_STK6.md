# STK6 이행 보고서 (실사 화면 보류분 입력)

## 1. 수정한 파일 목록 (owns 대조)
- `src/services/scm/scm-actions/inventory-audits.ts`: 선택 필드 `hold_qty_counted` 검증(정수, 0 이상, <= physical_qty) 및 보류량 조정 반영 (`QC_HOLD_SET_BY_AUDIT`, `qc_hold_adjusted`)
- `src/services/scm/scm-actions/inventory-audits.holdInput.test.ts`: 보류 입력(증가/감소), 검증 오류(초과/음수/소수), 미입력 fallback 테스트 (5개 케이스)
- `src/hooks/useInventoryAudit.ts`: `hold_qty_counted` 상태 관리, 초기값 세팅, `handleHoldQtyChange` 핸들러 및 보류분 변경 시 제출 대상 포함
- `src/app/[lang]/orders/inventory-audit/components/InventoryAuditContent.tsx`: 보류 있는 품목 대상 `보류분` 입력창, `정상분` 자동 계산 표시, 검증 오류/경고 문구 표시
- `src/app/[lang]/orders/inventory-audit/components/inventoryAuditHold.logic.ts`: `needsHoldInput`, `validateHold`, `holdWarning` 순수 함수
- `src/app/[lang]/orders/inventory-audit/components/inventoryAuditHold.logic.test.ts`: logic 유닛 테스트 (12개 케이스)
- `src/locales/ko.json`, `en.json`, `ja.json`, `zh.json`: `보류분`, `정상분`, `보류량이 실사 수량으로 줄어듭니다`, `보류분 수량이 유효하지 않습니다.` 4개 국어 번역 키 등록
- `REPORT_STK6.md`: 완료 보고서

## 2. Verify 실행 결과 (종료 코드: exit 0)
```text
Running verify: node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/kst-guard.mjs && node scripts/harness/error-leak-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/services/scm/scm-actions/inventory-audits.ts src/services/scm/scm-actions/inventory-audits.holdInput.test.ts src/hooks/useInventoryAudit.ts "src/app/[lang]/orders/inventory-audit/components/InventoryAuditContent.tsx" "src/app/[lang]/orders/inventory-audit/components/inventoryAuditHold.logic.ts" "src/app/[lang]/orders/inventory-audit/components/inventoryAuditHold.logic.test.ts" && npx vitest run src/services/scm "src/app/[lang]/orders/inventory-audit" src/hooks src/lib/inventory && npm run check-i18n && node scripts/harness/line-guard.mjs
PASS view-inline guard: 0 violations found
[Modal Portal] PASS: 916 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
[kst-guard] 실측치: A(toLocale)=85, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS (개선 감지): 기준선을 다음으로 낮출 수 있습니다 -> A: 85 (기준선 86)
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-stk6

 Test Files  81 passed (81)
      Tests  454 passed (454)
   Start at  05:23:40
   Duration  13.58s (transform 12.34s, setup 0ms, import 99.58s, tests 1.55s, environment 13ms)

> my-db@1.0.0 check-i18n
> node scripts/check_i18n.js

[i18n-checker] Currently registered translation keys count: 7583
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (56) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (650) within ratchet limit (697).
⚠️ [i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values:
  - src/components/common/BusinessCheckInput.tsx
  - src/components/common/MesWeatherWidget.tsx
  - src/components/common/OcrDocumentScannerModal.tsx
  - src/components/finance/CreditRiskAlarmBanner.tsx
  - src/components/PolicyModal.tsx
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.

[ALL VERIFY GATES PASSED CLEANLY]
```

## 3. 처리하지 못한 항목
- 없음 (모든 항목 완료)

## 4. 작업 중 발견했으나 범위 밖이라 안 고친 사항
- 없음
