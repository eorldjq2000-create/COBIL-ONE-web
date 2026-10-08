# ITEMLT1 이행 보고서 (품목 리드타임·최소 발주량 인라인 입력 및 서버 정수 범위 검증)

## 1. 수정한 파일 목록 (owns 대조)
- [x] `src/services/inventory/itemUpdate.ts` (198줄, EDITABLE_ITEM_FIELDS에 lead_time_days·moq 추가, InvalidPlanningFieldError, 정수 범위 검증)
- [x] `src/services/inventory/itemUpdate.leadTime.test.ts` (127줄, 0·365·"14" 허용/저장, 음수/초과/실수/문자열 400 + 트랜잭션 쓰기 0회, moq 1~1000000 검증 등 6개 시나리오 전원 통과)
- [x] `src/hooks/useItemTable.ts` (189줄, EditableItemField 유니온에 lead_time_days·moq 추가)
- [x] `src/hooks/item/useItemTableActions.ts` (166줄, 숫자 필드 배열에 lead_time_days·moq 추가, 빈 값 입력 방지 유지)
- [x] `src/components/inventory/item-table-row/ItemTableRowEditableCells.tsx` (197줄, 단가 셀 뒤 인라인 편집 셀 2개 추가, 0일/일 접미사, 빈 값 "-" 처리)
- [x] `src/components/inventory/item-table/ItemDesktopTable.tsx` (162줄, 단가 th 뒤 리드타임·최소발주 th 추가, 빈 목록 colSpan 12/11 조정)
- [x] `src/locales/ko.json` (`inventory.plan.*` 3개 키 등록: 리드타임, 최소발주, 일)
- [x] `src/locales/en.json` (`inventory.plan.*` 3개 키 등록: Lead time, MOQ, days)
- [x] `src/locales/ja.json` (`inventory.plan.*` 3개 키 등록: リードタイム, 最小発注, 日)
- [x] `src/locales/zh.json` (`inventory.plan.*` 3개 키 등록: 交货期, 最小订货量, 天)
- [x] `REPORT_ITEMLT1.md` (완료 보고서)

## 2. 항목별 구현 결과
1. **서버(itemUpdate.ts)**:
   - `EDITABLE_ITEM_FIELDS` 배열 끝에 `'lead_time_days'`, `'moq'` 추가.
   - 트랜잭션 진입 전(`runTransaction` 호출 전) `validateInt`를 통해 `lead_time_days`(0~365 정수) 및 `moq`(1~1,000,000 정수) 검증.
   - 유효하지 않은 값 입력 시 `InvalidPlanningFieldError`(status 400, 메시지 한국어) 던짐.
   - 통과한 값은 숫자로 변환하여 `updateData`에 주입 후 기존 루프를 통해 정상 저장.
   - 파일 줄 수 198줄로 200줄 래칫 철저 준수.
2. **새 테스트 itemUpdate.leadTime.test.ts**:
   - `lead_time_days` 0, 365, "14" 허용 후 payload 저장 검증.
   - `lead_time_days` -1, 366, 1.5, "abc" 400 에러 및 트랜잭션 쓰기 0회(`runTransaction` 미호출) 검증.
   - `moq` 1, 1000000 허용 후 저장, 0, 1000001 400 에러 및 트랜잭션 쓰기 0회 검증.
   - `lead_time_days`와 `moq` 동시 수정 정상 동작 검증.
   - 기존 `price` 단독 수정 시 planning 필드 영향 없음 검증.
3. **화면**:
   - `useItemTable.ts`: `EditableItemField`에 `"lead_time_days" | "moq"` 추가.
   - `useItemTableActions.ts`: 숫자 필드 배열에 두 필드 추가 (빈 값 검사 유지).
   - `ItemTableRowEditableCells.tsx`: 단가 셀 바로 뒤에 리드타임/최소발주 더블클릭 편집 셀 2개 배치 (미설정 시 "-", 리드타임은 `0일` 포함 숫자 뒤 `일`/`days` 표시).
   - `ItemDesktopTable.tsx`: 단가 th 바로 뒤에 th 2개 배치 (정렬 없음), 빈 목록 `colSpan` 10/9 → 12/11 조정.
4. **다국어(i18n)**:
   - ko, en, ja, zh 4개 언어 파일에 `inventory.plan.lead_time`, `inventory.plan.moq`, `inventory.plan.days` 키 동기화.
5. **금지 사항 준수**:
   - owns 밖 파일 수정 0건.
   - 기존 테스트(`itemUpdate.test.ts` 등) 무변경.
   - 품목 등록 폼 변경 없음.
   - git push 및 금고 접근 없음.
   - BOM 없이 UTF-8 저장 완료.

## 3. Verify 실행 결과 (exit 0)
```text
Test Files  88 passed (88)
Tests  450 passed (450)
Duration  11.83s

> my-db@1.0.0 check-i18n
> node scripts/check_i18n.js

[i18n-checker] Currently registered translation keys count: 7595
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (66) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (650) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
