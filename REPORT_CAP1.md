# REPORT — CAP1 창고 용량(파렛트) · 지점 합산 · 입고 경고

## 1. 수정한 파일 목록 (owns 대조)
수정 및 생성 파일 27개 (모두 PLAN.md `owns` 범위 내 일치, 파일당 200줄 이하 준수):

- `src/lib/inventory/palletCapacity.ts` (신규): 파렛트 계산 순수 함수 (`palletsFor`, `summarizeWarehouse`, `wouldExceed`)
- `src/lib/inventory/palletCapacity.test.ts` (신규): 경계값, 누락값, 수량 0/음수, 삭제 제외 등 단위 테스트 (8 tests pass)
- `src/lib/inventory/capacityPolicy.ts` (신규): 회사별 용량 정책 조회 (`Companies/{cc}/config/warehouse.capacity_policy`)
- `src/lib/inventory/capacityGuard.ts` (신규): 트랜잭션 외부 창고 품목 조회 및 입고 용량 초과 검사/409 차단 가드
- `src/lib/inventory/capacityGuard.test.ts` (신규): 목 DB 기반 WARN/BLOCK/예외 처리 검증 (5 tests pass)
- `src/app/api/warehouse/capacity/route.ts` (신규): 지점 격리(HQ 전사 / branches 파라미터 / 지점 스코프) 창고별 용량 요약 API
- `src/app/api/warehouse/capacity/route.test.ts` (신규): 지점 격리 및 전사 필터링 테스트 (3 tests pass)
- `src/app/api/inventory/settings/capacity-policy/route.ts` (신규): 회사 용량 정책 GET/PUT (master/admin RBAC + auditLogger)
- `src/app/api/inventory/settings/capacity-policy/route.test.ts` (신규): 일반 직원 403 차단 및 쓰기 0회 테스트 (4 tests pass)
- `src/services/scm/scm-actions/shipments.ts`: 입고 검수(`handleInboundCheck`) 시 사전 계산 병렬 연결, BLOCK 409 반환, WARN 초과 시 `capacity_warning` 응답 병합 (187줄)
- `src/app/api/inventory/transactions/route.ts`: type `IN` 거래 시 사전 용량 검사 및 `capacity_warning` 병합 (198줄)
- `src/services/inventory/itemUpdate.ts`: `EDITABLE_ITEM_FIELDS` 및 `validateInt(1~1,000,000)`에 `units_per_pallet` 추가 (197줄)
- `src/lib/inventory/importColumns.ts`: 엑셀 임포트 필드 정의 및 검증에 `units_per_pallet` (팔레트적재수량) 추가 (124줄)
- `src/services/inventory/excelImportCommit.ts`: 엑셀 일괄 등록 생성/갱신 필드 배열에 `units_per_pallet` 추가 (191줄)
- `src/hooks/sidebar/useWarehouseMutations.ts`: `ListSchema`, `createListMutation`, `updateListMutation`에 선택 `capacity_pallets` 추가 (191줄)
- `src/components/sidebar/WarehouseCreateModal.tsx`: 신규 창고 생성 시 `capacity_pallets` 숫자 입력 필드 추가 (139줄)
- `src/components/warehouse/WarehouseCapacityField.tsx` (신규): 기존 창고 상세 상단 최대 파렛트 수 표시 및 수정 저장 인라인 필드 (140줄)
- `src/components/warehouse/WarehouseDetailView.tsx`: 상단 헤더 하단에 `WarehouseCapacityField` 배치 (123줄)
- `src/components/warehouse/WarehouseCapacityCard.tsx` (신규): 대시보드 창고별 용량 막대, 사용률 색상(90% 주황, 초과 빨강), 지점 선택 필터, 미입력 품목 안내 (168줄)
- `src/components/warehouse/WarehouseDashboardContent.tsx`: `AbcXyzPanel` 하단에 `WarehouseCapacityCard` 1줄 추가 (146줄)
- `src/components/settings/CapacityPolicySection.tsx` (신규): 워크스페이스 설정 탭 창고 용량 초과 시 정책(WARN/BLOCK) 선택 UI (118줄)
- `src/components/settings/tabs/WorkspaceTabContent.tsx`: 마스터/관리자 영역에 `CapacityPolicySection` 추가 (96줄)
- `src/locales/ko.json`, `en.json`, `ja.json`, `zh.json`: 다국어 키 8종 추가
- `REPORT_CAP1.md` (신규): 결과 보고서

## 2. verify 명령 실제 실행 결과 (exit code 0)
실행 명령:
`cmd /c "node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/error-leak-guard.mjs && node scripts/harness/kst-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/lib/inventory src/app/api/warehouse/capacity src/app/api/inventory/settings src/services/scm/scm-actions/shipments.ts src/app/api/inventory/transactions/route.ts src/services/inventory src/hooks/sidebar/useWarehouseMutations.ts src/components/sidebar/WarehouseCreateModal.tsx src/components/warehouse src/components/settings && npx vitest run src/lib/inventory src/app/api/warehouse src/app/api/inventory src/services/scm src/services/inventory src/components/warehouse src/components/settings src/lib/toastLibraryGuard.test.ts && npm run check-i18n && node scripts/harness/line-guard.mjs"`

끝 10줄 출력 원문:
```
[i18n-checker] Currently registered translation keys count: 7650
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (80) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (651) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
Exit Code: 0
```

## 3. 처리하지 못한 항목
- 없음 (계획서의 모든 단계 완벽 이행 완료)

## 4. 이번 범위 밖 입고 경로 및 다음 작업 목록
- **이번 범위 밖 입고 경로 (PLAN 명시)**:
  - 엑셀 일괄 등록 입고 (`src/services/inventory/excelImportCommit.ts`)
  - 창고 간 재고 이동 입고 (`src/app/api/warehouse/branch-transfer/route.ts`)
  - 고객 반품 입고 (`src/services/scm/scm-actions/returns.ts`)
  - 생산 입고 / MES 완제품 입고 (`src/services/mes/...`)
- **다음 작업 (입고 검수 화면 toast.warning 연동)**:
  - `src/app/[lang]/orders/inbound/inspect/components/InboundInspectContent.tsx`: 입고 검수 API 응답의 `capacity_warning` 수신 시 `toast.warning(t('warehouse.capacity.warning', ...))` 알림 노출
  - `src/hooks/item/useItemTableSubmitActions.ts`: 개별 재고 입고 트랜잭션 응답의 `capacity_warning` 처리
