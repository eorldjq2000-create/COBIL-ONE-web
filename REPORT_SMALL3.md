# REPORT_SMALL3

## 1. 수정한 파일 목록 (owns 대조)
- `src/hooks/mydb-dashboard/useDashboardInventoryTable.ts`: 외부 cdnjs 스크립트 로드 제거, `@/lib/excel/excelEngine`의 `loadExcelJsEngine("excel-load")`로 대체.
- `src/components/inventory/item-table/getItemExpirationStatus.ts`: `new Date()`/`setHours` 제거, `toKstDateString()` 및 `calcDaysDiff` 기반 한국 표준시 계산 함수로 교체.
- `src/components/inventory/item-table/getItemExpirationStatus.test.ts`: 신규 작성. 2026-10-09 기준 잔여일수 계산 및 표시 상태 판정 단위 테스트 5건 전체 PASS.
- `src/components/inventory/item-table-row/ItemTableRowEditableCells.tsx`: 유통기한 셀 뒤에 만료(`< 0`, `inventory.expiry.expired`) 및 임박(`0~30`, `inventory.expiry.soon` + ` D-` + days) 배지 렌더링 추가.
- `src/data/erpModules/categories.ts`: `cat-management` > `analytics` 그룹에 `['NEW', 'ai-governance', '/ai-governance', 'catitem.ai_governance']` 등록.
- `src/data/erpModules/menuLinks.aiGovernance.test.ts`: 신규 작성. `/ai-governance` 메뉴 트리 1회 포함, analytics 그룹 소속, master/admin 권한 판정 및 staff 차단 검증 PASS.
- `src/locales/ko.json`: `catitem.ai_governance`, `inventory.expiry.expired`, `inventory.expiry.soon` 번역 키 추가.
- `src/locales/en.json`: `catitem.ai_governance`, `inventory.expiry.expired`, `inventory.expiry.soon` 영문 번역 키 추가.
- `src/locales/ja.json`: `catitem.ai_governance`, `inventory.expiry.expired`, `inventory.expiry.soon` 일문 번역 키 추가.
- `src/locales/zh.json`: `catitem.ai_governance`, `inventory.expiry.expired`, `inventory.expiry.soon` 중문 번역 키 추가.
- `REPORT_SMALL3.md`: 본 보고서.

모든 변경 파일은 `owns` 목록 내에 완벽히 일치합니다.

## 2. 항목별 작업 결과
1. **엑셀 로더 교체**: `useDashboardInventoryTable.ts` 내 CDN 동적 script 로드 블록 제거 및 `loadExcelJsEngine("excel-load")` 대체 완료 (`git grep -n "cdnjs" -- src/hooks` 0건 확인).
2. **유통기한 계산 함수 KST 표준화**: `getItemExpirationStatus.ts` 내 브라우저 시간대 의존 제거, `calcDaysDiff` 부호 반전 및 `toKstDateString` 적용, `getItemExpirationStatus.test.ts` 테스트 5건 통과.
3. **유통기한 배지 UI 연동**: `ItemTableRowEditableCells.tsx` 유통기한 셀에 만료(빨간색 배지) 및 임박(주황색 배지 `D-{days}`) 추가, 다국어 `t()` 함수 적용.
4. **AI 관리 메뉴 연결**: `categories.ts` 내 `ai-governance` 메뉴 항목 추가 (master/admin restricted), `menuLinks.aiGovernance.test.ts` 테스트 통과.
5. **다국어(i18n) 동기화**: ko/en/ja/zh 4개 언어 파일에 `catitem.bi` 동일 위치로 3개 신규 키 동기화, `npm run check-i18n` 0 결함 통과.

## 3. verify 실행 결과 (exit code: 0)
- 실행 명령:
  `node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/kst-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/hooks/mydb-dashboard/useDashboardInventoryTable.ts src/components/inventory/item-table/getItemExpirationStatus.ts src/components/inventory/item-table/getItemExpirationStatus.test.ts src/components/inventory/item-table-row/ItemTableRowEditableCells.tsx src/data/erpModules/categories.ts src/data/erpModules/menuLinks.aiGovernance.test.ts && npx vitest run src/components/inventory src/data/erpModules src/lib/excel && npm run check-i18n && node scripts/harness/line-guard.mjs`
- Exit Code: `0`

### verify 끝 10줄 출력
```text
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
```

## 4. 처리하지 못한 항목
- 없음 (전체 6개 단계 100% 완료).

## 5. 범위 밖이라 안 고친 발견 사항
- 없음.
