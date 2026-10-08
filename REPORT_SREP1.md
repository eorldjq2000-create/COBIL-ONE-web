# REPORT — SREP1: 영업 보고서

## 1. 수정한 파일 목록 (owns 대조)
- `src/lib/sales/salesReport.ts` (신규, 순수 집계 및 범위 검증 로직)
- `src/lib/sales/salesReport.test.ts` (신규, 순수 함수 단위 테스트 11건)
- `src/app/api/sales/report/route.ts` (신규, 영업 보고서 서버 집계 API)
- `src/app/api/sales/report/route.test.ts` (신규, 권한·범위·지점격리·상한 테스트 6건)
- `src/components/sales/report/salesReportExcel.ts` (신규, 3개 시트 엑셀 내보내기)
- `src/components/sales/report/useSalesReport.ts` (신규, 영업 보고서 데이터 훅)
- `src/components/sales/report/SalesReportPanel.tsx` (신규, 영업 보고서 UI 패널)
- `src/components/sales/frames/SalesDashboardFrame.tsx` (수정, 대시보드 카드 하단 패널 삽입)
- `src/locales/ko.json` (수정, 다국어 번역 키 14개 추가)
- `src/locales/en.json` (수정, 다국어 번역 키 14개 추가)
- `src/locales/ja.json` (수정, 다국어 번역 키 14개 추가)
- `src/locales/zh.json` (수정, 다국어 번역 키 14개 추가)
- `REPORT_SREP1.md` (신규, 결과 보고서)

## 2. 핵심 구현 요약 및 지점 범위 선택
- **지점 범위 방식**: `scope !== 'ALL'`일 때 `scopeAdminQuery(query, scope)`를 적용하여 Firestore 쿼리 레벨에서 지점 범위를 필터링하고(`branch_uid in scope`), 기존 E7 색인(`branch_uid ASC, created_at DESC`)을 활용함. 추가로 `filterByScope`를 통해 인메모리 2차 검증을 방어적으로 적용함.
- **서버 집계 API**: KST 기준 기간을 UTC Date로 변환해 `created_at` 범위 쿼리 및 `limit(5001)` 적용. 5,000건 초과 시 `truncated: true` 및 5,000건 상한 집계. 권한 미충족 시 SalesOrders 컬렉션 쿼리 0회 즉시 차단(403).
- **엑셀 다운로드**: `loadExcelJsEngine` 및 `downloadWorkbook`을 사용하여 월별 매출, 거래처 상위 20, 상태별 건수의 3개 시트로 구성된 xlsx 파일 다운로드 제공.
- **다국어(i18n) 및 래칫 준수**: 4개 국어(ko/en/ja/zh) 번역 등록, 하드코딩 한국어 JSX 없음, 200줄 래칫(28개 유지), KST 래칫 및 Error Leak Guard 통과.

## 3. verify 실행 결과 (exit code: 0)

```
PASS view-inline guard: 0 violations found
[Modal Portal] PASS: 912 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 93 (기준선: 94)
[Error Leak Guard] PASS: 기준선을 93로 낮출 수 있습니다. (현재: 93 / 기존: 94)

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-srep1

 Test Files  16 passed (16)
      Tests  102 passed (102)
   Start at  01:21:42
   Duration  4.45s (transform 905ms, setup 0ms, import 4.44s, tests 2.39s, environment 6ms)

> my-db@1.0.0 check-i18n
> node scripts/check_i18n.js

[i18n-checker] Currently registered translation keys count: 7498
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (53) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (648) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 4. 미처리 항목 및 발견 사항
- 처리하지 못한 항목: 없음 (모든 요구사항 완료).
- 범위 밖이라 수정하지 않은 발견 사항: 없음.
