# REPORT_MC6.md — 자재소요 화면: 경고·거래처 상태·제외 건수·실행 이력

## 1. 1~6 요구사항 대비 구현 결과

| 번호 | 요구사항 | 구현 파일 및 함수 / 컴포넌트 | 상태 |
|---|---|---|---|
| 1 | `buildWarnings(flags, cycleItems)`: 순수 함수, 비어있는 항목 제외, flags 없으면 [], cycle 중복 제거 | `src/app/[lang]/production/mrp/components/mrpView.logic.ts` (`buildWarnings`) | 완료 (PASS) |
| 2 | `vendorLabel(m)`: 거래처 미지정 및 ID 부재 시 unassigned: true, text: '', 지정 시 공급사명 | `src/app/[lang]/production/mrp/components/mrpView.logic.ts` (`vendorLabel`) | 완료 (PASS) |
| 3 | `poResultSummary(data)`: created, excluded, excludedItems 추출 | `src/app/[lang]/production/mrp/components/mrpView.logic.ts` (`poResultSummary`) | 완료 (PASS) |
| 4 | `MrpContent` & `MrpWarningsBanner`: explode 응답 flags/cycleItems/runId 저장, 경고 배너 표출, 가짜 협력사 제거 및 거래처 미지정 amber 배지, leadTimeAssumed 추정 표시 | `MrpWarningsBanner.tsx`, `MrpContent.tsx` | 완료 (PASS) |
| 5 | 발주 생성 결과 토스트: excluded > 0 일 때 미지정 자재 제외 건수 및 최대 5개 품목 경고 토스트 | `MrpContent.tsx` (`handleGeneratePurchaseOrders`) | 완료 (PASS) |
| 6 | `MrpRunsHistory`: 최근 20건 실행 이력 표(KST 일시, 제품, 수량, 납기, 예상비용, 미지정 거래처 수), 행 클릭 시 ?runId로 불러오기(onLoadRun), 새로고침(refreshKey), 로딩/에러/빈 상태 | `MrpRunsHistory.tsx`, `MrpContent.tsx` | 완료 (PASS) |

## 2. MrpContent.tsx 줄 수 전후 비교
- 작업 전: 262줄 (기존 기준선 초과 파일)
- 작업 후: 259줄 (-3줄 감축, 261줄 이하 제한 완벽 충족)
- 신규 컴포넌트 줄 수:
  - `MrpWarningsBanner.tsx`: 75줄 (200줄 이하)
  - `MrpRunsHistory.tsx`: 167줄 (200줄 이하)
  - `mrpView.logic.ts`: 144줄 (200줄 이하)
  - `mrpView.logic.test.ts`: 124줄 (200줄 이하)

## 3. 단위 테스트 목록 (`mrpView.logic.test.ts`)
1. `buildWarnings > flags가 없으면(null/undefined) 빈 배열을 반환한다`
2. `buildWarnings > 각 kind의 개수와 품목을 정확히 매핑한다`
3. `buildWarnings > 비어 있는 항목은 경고 배열에서 제외한다`
4. `buildWarnings > cycleItems와 cycleProductCodes의 합집합 중복을 제거한다`
5. `vendorLabel > vendorStatus가 거래처 미지정이면 unassigned: true, text: 빈 문자열을 반환한다`
6. `vendorLabel > preferredVendorId가 없으면 unassigned: true, text: 빈 문자열을 반환한다`
7. `vendorLabel > 거래처가 정상 지정된 경우 이름과 unassigned: false를 반환한다`
8. `poResultSummary > excluded가 없을 때 excluded 0과 빈 목록을 반환한다`
9. `poResultSummary > excluded가 있을 때 건수와 품목 목록을 정확히 반환한다`
10. `poResultSummary > data가 null이나 undefined일 때 기본값을 반환한다`

## 4. verify 실행 결과 (끝 10줄)
```
> my-db@1.0.0 check-i18n
> node scripts/check_i18n.js

[i18n-checker] Currently registered translation keys count: 6877
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (53) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (661) within ratchet limit (697).
⚠️ [i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
- Total exit code: 0
