# REPORT_LOC2: 품목 ↔ 보관위치 연결 (LOC2)

## 1. 수정한 파일 목록 (owns 대조)
- [x] `src/services/inventory/itemLocation.ts` (신규): `readLocationForItem`, `applyLocation`, `detachOnTextEdit`, `matchLocationByCode`, `handleItemLocationUpdate` 구현 (124줄, 200줄 이하)
- [x] `src/services/inventory/itemLocation.test.ts` (신규): 3가지 에러, 정상 조회, applyLocation, detachOnTextEdit, matchLocationByCode 단위 테스트 14건 PASS
- [x] `src/services/inventory/itemUpdate.ts`: `EDITABLE_ITEM_FIELDS`에 `'location_id'` 추가, 트랜잭션 내 `handleItemLocationUpdate` 호출, location_id 덮어쓰기 방지 (174줄, 200줄 이하)
- [x] `src/services/inventory/itemUpdate.location.test.ts` (신규): location_id 설정 시 갱신, 타 창고 위치 400 및 update 0회, null 시 연결 해제, 문자열만 전달 시 detach, 수량 필드 무변경 테스트 5건 PASS
- [x] `src/app/api/inventory/items/route.ts`: POST에서 `location_id` 검증 및 `applyLocation`, PUT에서 `actor: userData` 전달 및 에러 코드 반환 (171줄, 200줄 이하)
- [x] `src/app/api/inventory/items/route.location.test.ts` (신규): POST 시 location_id 유효/비활성(400·생성 0회)/미전달 검증 3건 PASS
- [x] `src/services/inventory/excelImportCommit.ts`: 시작 시 창고 위치 1회 조회, `matchLocationByCode`로 코드 일치 행에 `location_id` 자동 기록 (168줄, 200줄 이하)
- [x] `src/services/inventory/excelImportCommit.location.test.ts` (신규): 위치 조회 1회, 신규/기존 코드 일치 행만 location_id 기록, 미일치/비활성 문자열 유지 검증 2건 PASS
- [x] `src/components/inventory/add-item/AddItemFormFields.tsx`: 창고 위치 목록 조회 후 사용 중 위치가 있으면 select(코드·이름)+직접입력 모드, 없으면 텍스트 입력, `t()` 리터럴 준수 (144줄, 200줄 이하)
- [x] `src/hooks/item/useItemTableActions.ts`: 등록 payload에 `location_id` 추가 및 폼 리셋 (165줄, 200줄 이하)
- [x] `src/locales/ko.json`: `"보관 위치 선택"`, `"직접 입력"` 번역 키 추가
- [x] `src/locales/en.json`: `"Select storage location"`, `"Direct input"` 번역 키 추가
- [x] `src/locales/ja.json`: `"保管場所を選択"`, `"直接入力"` 번역 키 추가
- [x] `src/locales/zh.json`: `"选择存放位置"`, `"直接输入"` 번역 키 추가
- [x] `REPORT_LOC2.md`: 본 보고서

## 2. 설계 및 아키텍처 특이사항
- **`assertBranchAccess` 중복**: LOC1의 `locationService.ts`에 위치한 `assertBranchAccess` 함수가 `export`되어 있지 않고 `locationService.ts`가 `owns` 범위 밖이므로, 동일한 지점 검사 로직을 `itemLocation.ts`에 독립 구현함.

## 3. verify 실제 실행 결과 및 exit code
- **명령어**:
  `cmd /c "node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/kst-guard.mjs && node scripts/harness/error-leak-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/services/inventory/itemLocation.ts src/services/inventory/itemLocation.test.ts src/services/inventory/itemUpdate.ts src/services/inventory/itemUpdate.location.test.ts src/app/api/inventory/items/route.ts src/app/api/inventory/items/route.location.test.ts src/services/inventory/excelImportCommit.ts src/services/inventory/excelImportCommit.location.test.ts src/components/inventory/add-item/AddItemFormFields.tsx src/hooks/item/useItemTableActions.ts && npx vitest run src/services/inventory src/app/api/inventory src/lib/inventory src/hooks/item src/lib/branch/hqLiteralGuard.test.ts && npm run check-i18n && node scripts/harness/line-guard.mjs"`
- **Exit Code**: 0 (전체 성공)
- **실행 결과 끝 10줄**:
```
> my-db@1.0.0 check-i18n
> node scripts/check_i18n.js

[i18n-checker] Currently registered translation keys count: 7557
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
```

## 4. 처리하지 못한 항목
- 없음 (100% 완료)

## 5. 범위 밖이라 안 고친 발견 사항
- 없음

## 6. attempt 2 — typeof 분기 제거 및 트랜잭션 보장
- `src/services/inventory/itemLocation.ts`: `readLocationForItem` 및 `handleItemLocationUpdate`의 `tx` 매개변수 타입을 `Transaction | null`로 명시하고, `typeof tx.get === 'function'` 분기를 제거하여 `const locSnap = tx ? await tx.get(locRef) : await locRef.get();`로 외과적 수정 완료.
- `src/services/inventory/itemLocation.test.ts`: `tx` 객체가 전달될 때 `tx.get(locRef)`을 호출하여 위치를 정상 조회하는지 검증하는 단위 테스트 추가.
- `grep -rn "typeof .*\.get === 'function'" src/services/inventory/itemLocation.ts`: 0건 확인 완료.
- `verify`: 전체 게이트 exit code 0 확인 완료.
