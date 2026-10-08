# REPORT_BS2 — 서버 스캔 해석기 + 클라 훅

## 1. 작업 번호별 대비 표

| 작업 번호 | 요구사항 | 구현 내용 및 반영 파일 | 상태 |
|---|---|---|---|
| 작업 1 | `POST {code, listId?}`: `verifyUser` 인증 + `company_code` 필수 검증, BS1 `normalizeScan` + 후보군 생성 (상한 64자) | `src/app/api/inventory/scan-resolve/route.ts` (인증/권한/길이/타입 검증) | 완료 |
| 작업 2 | `Inventory_Lists`(limit 100, `is_deleted!==true`) 대상 `readBranchSwitch` + `branchScope` + `filterByScope` 지점 격리 필터링. `listId` 지정 시 해당 창고만 조회하며 범위 밖/미존재 시 404 `NOT_FOUND` | `src/lib/barcode/resolveScan.ts` (`WarehouseNotFoundError` 및 범위 필터) | 완료 |
| 작업 3 | 창고별 `Items where sku_code in 후보 limit 5` 병렬 조회, `is_deleted===true` 제외. 결과 status(FOUND/AMBIGUOUS/NOT_FOUND/INVALID), items, parsed, gtinValid 반환 (FOUND는 정확히 1건) | `src/lib/barcode/resolveScan.ts` (`Promise.all` 병렬 조회 및 정밀 매핑) | 완료 |
| 작업 4 | `scanFlow.logic.ts`: 응답 -> 화면 동작(`select`/`pick`/`register`/`reject`) 매핑, 동일 코드 연속 스캔 1.5초 디바운스(시계 주입), AMBIGUOUS 선택지 정렬(요청 창고 우선) | `src/hooks/scan/scanFlow.logic.ts` (순수 함수 분리 및 단위 테스트) | 완료 |
| 작업 5 | `useUnifiedScan({listId?})`: `@/lib/apiClient` `apiFetch` 호출, 진행 중 중복 호출 방지 | `src/hooks/scan/useUnifiedScan.ts` (상태 훅 및 중복 호출 가드) | 완료 |

## 2. 변형 입력 테스트 목록

### `src/app/api/inventory/scan-resolve/route.test.ts`
- `401/403: 인증 실패 및 회사코드 누락 시 거부 (쓰기 0회)`
- `400: 본문 없음, 비객체, 숫자/배열/객체/65자/공백 code 시 거부 (쓰기 0회)`
- `404: listId 미존재, 삭제됨, 지점 격리 시 404 NOT_FOUND (쓰기 0회)`
- `200 FOUND: 정상 1건 조회 성공 (쓰기 0회)`
- `200 AMBIGUOUS: 같은 SKU 2건 시 AMBIGUOUS 반환 (첫 건 미선택)`
- `200 GTIN 오류 체크: 체크디지트 오류 시 gtinValid:false 로 조회 수행`
- `200 삭제 품목 제외 및 지점 격리 동작 확인`
- *모든 거부 및 정상 케이스에서 Firestore `set/update/add/delete` 0회 호출 단언 완료*

### `src/lib/barcode/resolveScan.test.ts`
- `단일 창고 정확히 1건 일치 시 FOUND 반환`
- `다중 창고 또는 동일 창고 다수 일치 시 AMBIGUOUS 반환`
- `일치 항목 없거나 삭제 품목만 존재 시 NOT_FOUND 반환`
- `유효 GTIN 및 체크디지트 오류 GTIN 식별 검증`
- `GS1 AI 파싱 검증 (gtin, lot, serial)`
- `지점 격리 활성화 시 타 지점 창고 조회 배제`
- `listId 지정 시 해당 창고만 조회하며 미존재/삭제/격리창고 시 WarehouseNotFoundError 발생`
- `비정상 코드(빈값, 65자 초과 등) 시 INVALID 상태 반환`

### `src/hooks/scan/scanFlow.logic.test.ts`
- `각 응답 상태를 적절한 화면 액션으로 매핑한다`
- `동일 바코드 1.5초 미만 재스캔 시 무시(true), 1.5초 이상 경과 시 허용(false)`
- `다른 바코드 스캔 시 1.5초 미만이어도 허용`
- `빈 코드 입력 시 무시하지 않음`
- `updateDebounceState 로 최신 상태 갱신`
- `requestedListId 가 주어지면 해당 창고 품목이 최우선 정렬됨`
- `requestedListId 가 없거나 빈 문자열이면 기존 순서 유지`
- `빈 배열이나 1개 이하 품목도 안전하게 처리`

## 3. verify 실행 결과 (끝 10줄)

```
[i18n-checker] Currently registered translation keys count: 7114
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (53) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (661) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
