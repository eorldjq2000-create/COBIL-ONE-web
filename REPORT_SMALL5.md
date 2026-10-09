# REPORT_SMALL5

## 1. 수정 파일 목록 (owns 대조)
- `src/app/[lang]/warehouse/shorts/components/types.ts`: 수정 (`WarehouseShortsItem` 에 `leadTimeDays?: number | null`)
- `src/app/[lang]/warehouse/shorts/components/useShortsItems.ts`: 수정 (반환 객체에 `leadTimeDays` 정수 검증 주입 및 map 반환 타입 지정)
- `src/app/[lang]/warehouse/shorts/components/shorts.logic.ts`: 수정 (`ShortagePrRow.leadTimeDays`, `buildPrBody` 최댓값 또는 기본 7일 계산)
- `src/app/[lang]/warehouse/shorts/components/shorts.leadTime.test.ts`: 생성 (리드타임 5개 케이스 단위 테스트)
- `src/components/sales/report/useSalesReport.ts`: 수정 (`errorCode` 상태 관리 및 반환)
- `src/components/sales/report/SalesReportPanel.tsx`: 수정 (`RANGE_EXCEEDED` 분기 안내 및 5,000건 절단 배지 힌트 문구 추가)
- `src/lib/inventory/importColumns.ts`: 수정 (`location` 별칭에 `'위치코드', 'location_code'` 추가)
- `src/lib/inventory/importColumns.locationCode.test.ts`: 생성 (위치코드/location_code/위치 매핑 검증 단위 테스트)
- `src/locales/ko.json`: 수정 (`sales.report.rangeExceeded`, `sales.report.splitHint` 한국어 추가)
- `src/locales/en.json`: 수정 (`sales.report.rangeExceeded`, `sales.report.splitHint` 영어 추가)
- `src/locales/ja.json`: 수정 (`sales.report.rangeExceeded`, `sales.report.splitHint` 일본어 추가)
- `src/locales/zh.json`: 수정 (`sales.report.rangeExceeded`, `sales.report.splitHint` 중국어 추가)
- `REPORT_SMALL5.md`: 생성 (보고서)

owns 외 수정 파일: 없음

## 2. 항목별 결과
1. **(16) 부족재고 구매요청 리드타임 반영**
   - `types.ts` `WarehouseShortsItem` 및 `shorts.logic.ts` `ShortagePrRow`에 `leadTimeDays?: number | null` 필드 추가.
   - `useShortsItems.ts`에서 Firestore 문서의 `lead_time_days`를 `Number.isInteger(data.lead_time_days) && data.lead_time_days >= 1 ? data.lead_time_days : null`로 파싱하여 행에 주입.
   - `buildPrBody`에서 선택 행 중 유효한 `leadTimeDays`의 최댓값(없으면 7일)을 계산하여 `needed_by`를 산출.
   - **전달 경로 근거**: `ShortsContent.tsx:32`에서 `useShortsItems`의 `items`를 필터링하여 `selectedRows`를 생성하고, `ShortsContent.tsx:49` -> `useCreateShortagePr.ts:21` `createPr(selectedRows, ...)` -> `buildPrBody(selectedRows, todayKst)`로 그대로 전달되므로 `leadTimeDays`가 끝까지 유실 없이 전달됨.
   - 새 테스트 `shorts.leadTime.test.ts` 작성(전부 없음 → +7 / 3·14 섞임 → +14 / 하나만 21 → +21 / 0·null 무시 → +7 / 1 → +1) 및 통과.

2. **(18) 영업 보고서 기간 초과 및 절단 배지 안내**
   - `useSalesReport.ts`: 실패 응답 body의 `code`를 `errorCode` 상태로 관리하고 반환.
   - `SalesReportPanel.tsx`: `errorCode === 'RANGE_EXCEEDED'`일 때 `t('sales.report.rangeExceeded') || '조회 기간은 최대 366일입니다. 기간을 나눠 조회하세요.'` 노출, 5,000건 절단 배지 뒤에 ` — ` + `t('sales.report.splitHint') || '기간을 나눠 조회하세요'` 노출.
   - 200줄 래칫 준수를 위해 구조분해 할당 라인을 정돈하여 `SalesReportPanel.tsx`를 194줄로 유지.

3. **(21) 엑셀 위치코드 열 이름 매핑**
   - `importColumns.ts`: `location` 필드 `aliases` 끝에 `'위치코드', 'location_code'` 추가.
   - 새 테스트 `importColumns.locationCode.test.ts` 작성(위치코드, location_code, 기존 위치 및 타 별칭 매핑 유지) 및 통과.

4. **로케일 4개 국어 추가**
   - `ko.json`, `en.json`, `ja.json`, `zh.json`에 `sales.report.rangeExceeded` 및 `sales.report.splitHint` 일괄 추가.
   - `npm run check-i18n` 검사 0 dot-notation missing keys로 전체 통과.

## 3. verify 실제 출력 및 exit code
- 실행 명령:
```bash
node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/kst-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 "src/app/[lang]/warehouse/shorts/components" src/components/sales/report src/lib/inventory/importColumns.ts src/lib/inventory/importColumns.locationCode.test.ts && npx vitest run "src/app/[lang]/warehouse/shorts" src/components/sales src/lib/sales src/lib/inventory src/services/inventory && npm run check-i18n && node scripts/harness/line-guard.mjs
```
- exit code: `0`
- verify 끝 10줄:
```
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (66) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (651) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 4. 처리하지 못한 항목
- 없음 (전체 완료)

## 5. 범위 밖이라 안 고친 발견 사항
- 없음
