# REPORT_QC2.md

## 1. 계획 1~6 항목 구현 대비표

| 번호 | 요구 항목 | 구현 내용 | 결과 |
|---|---|---|---|
| 1 | 등급 규칙 순수 함수 분리 | `gradeFromCounts(total, passed)` 순수 함수로 분리하여 `evaluateSupplierQuality`, `evaluateAllSuppliers` 공통 재사용 | 완료 |
| 2 | `evaluateSupplierQuality` 정정 | `supplierId` 누락 시 `{ status: 400 }` throw, Clients 조회 실패 시 `supplierName = supplierId` fallback ('공급사' 임의 생성 제거) | 완료 |
| 3 | `evaluateAllSuppliers` 구현 | 단일 수입검사 쿼리(1회, limit 200)로 `supplier_id`별 분리 집계, 미지정 건수 집계, `adminDb.getAll` 1회로 공급사명 일괄 조회, 합격률 오름차순 반환 | 완료 |
| 4 | GET `/api/qms/sqm` 분기 | `supplierId` 파라미터 존재 시 기존 단일 리포트, 부재 시 `evaluateAllSuppliers` 결과 반환 | 완료 |
| 5 | `qmsSqm.logic.ts` 순수 함수 | `gradeTone(grade)`(배지 색 클래스), `summarize(suppliers)`(A~D 등급별 카운트, 발주 주의 권고 수) 구현 | 완료 |
| 6 | SQM 화면 및 탭 네비게이션 | `QmsSqmTab.tsx` 신규 구현(요약 카드, 공급사별 수입검사 분석 테이블, 신규 발주 주의 배지 노출, 로딩/에러/빈 상태), `QmsTabNav`에 "공급사 품질" 탭 추가, `QmsDashboardView`에 마운트 | 완료 |

## 2. QmsDashboardView.tsx 줄 수 전후 비교

- 변경 전: 439줄
- 변경 후: 435줄
- 판정: 기준선(438줄 이하) 충족 (435 <= 438)

## 3. 테스트 목록

### `src/lib/qms/supplierQualityEngine.qc2.test.ts`
1. `gradeFromCounts boundaries > returns grade A for 2 inspections with 0 failures (< 3 inspections)`
2. `gradeFromCounts boundaries > returns grade C for 2 inspections with 1 failure (< 3 inspections)`
3. `gradeFromCounts boundaries > returns grade D and orderBlockRecommended for 3 inspections with 1 failure (66.7% < 90%)`
4. `gradeFromCounts boundaries > returns grade B for 95.0% pass rate (>= 95% and < 98%)`
5. `gradeFromCounts boundaries > returns grade C for 90.0% pass rate (>= 90% and < 95%)`
6. `gradeFromCounts boundaries > returns grade A for 98.0% or higher pass rate`
7. `evaluateSupplierQuality > throws error with status 400 when supplierId is empty`
8. `evaluateSupplierQuality > sets supplierName = supplierId when client document does not exist`
9. `evaluateAllSuppliers > groups 2 suppliers separately, counts unassigned, queries inspections once and calls getAll once`

### `src/components/qms/tabs/qmsSqm.logic.test.ts`
1. `gradeTone > returns emerald classes for grade A`
2. `gradeTone > returns blue classes for grade B`
3. `gradeTone > returns amber classes for grade C`
4. `gradeTone > returns rose classes for grade D`
5. `gradeTone > returns neutral fallback for unknown grade`
6. `summarize > handles empty list correctly`
7. `summarize > aggregates grades and order block counts accurately`

## 4. verify 명령 실행 결과 (끝 10줄)

```
> my-db@1.0.0 check-i18n
> node scripts/check_i18n.js

[i18n-checker] Currently registered translation keys count: 6987
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (53) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (661) within ratchet limit (697).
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
