# REPORT_LOC3

## 1. 수정한 파일 목록 (owns 대조)
- `src/lib/logistics/pickingPreview.ts` (신규): 수주 품목별 창고 품목 탐색(임의 선택 배제: item_id → sku 1건 → name 1건, 2건 AMBIGUOUS, 0건 NOT_FOUND), Locations 캐시 조회(활성 및 창고 일치 검증) 및 위치/이름순 정렬 로직 (`sortPickingRows`, `buildPickingPreview`)
- `src/lib/logistics/pickingPreview.test.ts` (신규): id 정확 일치, sku 1건/2건, name 0건, location_id 활성/타창고/비활성, 남은 수량 0 제외, 위치 중복 캐시(읽기 1회), 쓰기 0 단언, 정렬 단위 테스트 (7건 통과)
- `src/app/api/logistics/shipments/picking-preview/route.ts` (신규): `GET /api/logistics/shipments/picking-preview` 라우트 (인증, `canManageWarehouse` 권한, 입력 검증, 404/403/500 에러 매핑)
- `src/app/api/logistics/shipments/picking-preview/route.test.ts` (신규): 미인증 401, 권한 없음 403, 입력 누락 400, 수주 없음 404, 성공 200 테스트 (5건 통과)
- `src/hooks/shipmentInstructLines.ts` (수정): `InstructLine`에 `match`, `available` 필드 추가, `applyPreview` 순수 함수 추가 및 `DEFAULT_BIN` export
- `src/hooks/shipmentInstructLines.preview.test.ts` (신규): `applyPreview` 병합, 정렬, 미리보기 미수신 시 원본 유지 단위 테스트 (3건 통과)
- `src/hooks/useShipmentCreator.ts` (수정): `selectedOrderId`와 `selectedWarehouseId`가 모두 선택되었을 때 최신 순번 보장(`previewSeqRef`) 미리보기 fetch 및 `applyPreview` 연동 (189줄로 200줄 래칫 준수)
- `src/app/[lang]/orders/shipments/new/PickingListTable.tsx` (수정): 위치 열에 코드 표시(미지정 시 `t('위치 미지정')`), `match === 'AMBIGUOUS'` 시 `t('같은 이름 품목 여러 개')`, `match === 'NOT_FOUND'` 시 `t('창고에 없음')` 배지 렌더링
- `src/locales/ko.json`, `en.json`, `ja.json`, `zh.json` (수정): 4개 언어에 동일한 키 (`"위치 미지정"`, `"같은 이름 품목 여러 개"`, `"창고에 없음"`) 등록
- `REPORT_LOC3.md` (신규): 보고서

## 2. verify 명령 실행 결과 (exit code: 0)

실행 명령:
`node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/kst-guard.mjs && node scripts/harness/error-leak-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/lib/logistics/pickingPreview.ts src/lib/logistics/pickingPreview.test.ts src/app/api/logistics/shipments/picking-preview/route.ts src/app/api/logistics/shipments/picking-preview/route.test.ts src/hooks/shipmentInstructLines.ts src/hooks/shipmentInstructLines.preview.test.ts src/hooks/useShipmentCreator.ts "src/app/[lang]/orders/shipments/new/PickingListTable.tsx" && npx vitest run src/lib/logistics src/app/api/logistics src/hooks src/lib/branch/hqLiteralGuard.test.ts && npm run check-i18n && node scripts/harness/line-guard.mjs`

verify 끝 10줄:
```text
[i18n-checker] Currently registered translation keys count: 7574
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (56) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (650) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 3. 처리하지 못한 항목
- 없음 (모든 항목 완료)

## 4. 범위 밖이라 안 고친 발견 사항
- 없음 (출하 POST·재고 차감 및 shipmentInstruct.ts 수정 일체 없음)
