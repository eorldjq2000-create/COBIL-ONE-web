# PGR24-ISCR 실행 보고서 (Attempt 2 보정 완료)

## 1. 개요 및 계약 이행
- **계약 ID**: PGR24-ISCR
- **목표**: 재고 입출고 생성 화면(`TransactionsContent`) 및 창고 재고 이동 화면(`BranchTransferContent`)을 기존 v2 API(`/api/v2/stock-receipts`, `/api/v2/inventory/movements`)에 실제 연결하고, 시스템설정 메뉴를 권한이 있는 사용자에게만 노출하도록 사이드바(`SidebarFooterNav`) 가드 적용.
- **Attempt 2 보정 목표**:
  1. `v2Mutate`에 `useWarehouseScope()`의 `companyId` / `branchId` 명시적 전달 및 `!scope.enabled` 시 제출 버튼 비활성화.
  2. 폼 재제출 시 동일 `Idempotency-Key` 재사용 메커니즘(`useRef`) 구현.
  3. `SidebarFooterNav.tsx` 권한 검사를 `hasPermission(appUser, 'canManageSettings')`로 일원화.
  4. i18n 15개 누락 키를 `src/locales/ko.json` 및 `src/locales/en.json`에 정식 추가하고, 미참조 파일 `src/i18n/warehouseMessages.ts` 삭제.
  5. UI 테스트 강화: 헤더 누락 시 400 반환 가짜 fetch 목 적용, `x-company-id` 헤더 단언, `it.each` 3건 입력 검증, `Number.isFinite` 검사, 재클릭 멱등키 보존 검증, 저장 후 수불 내역 GET 횟수 증가 및 새 행 렌더링 검증.
- **소유권(owns) 준수**:
  - `src/components/warehouse/TransactionsContent.tsx`
  - `src/components/warehouse/BranchTransferContent.tsx`
  - `src/components/warehouse/StockMovementForm.tsx`
  - `src/components/warehouse/BranchTransferForm.tsx`
  - `src/components/warehouse/__tests__/**`
  - `src/components/sidebar/SidebarFooterNav.tsx`
  - `src/components/sidebar/__tests__/**`
  - `src/locales/ko.json`
  - `src/locales/en.json`
  - `src/i18n/warehouseMessages.ts` (삭제)
  - `REPORT_PGR24-ISCR.md`
- **외부 파일 변경**: 0건 (`src/lib/v2/client.ts` 등 공용 파일 일체 미수정)

## 2. 세부 작업 내역 (Attempt 2)
1. **실패하는 UI 테스트 선행 작성 및 목 검증 강화**:
   - `StockMovementForm.ui.test.tsx` & `BranchTransferForm.ui.test.tsx`:
     - 가짜 fetch 목에서 `init.headers`에 `x-company-id`가 없으면 400 (`COMPANY_ID_REQUIRED`)을 반환하도록 강제하여 헤더 누락 시 테스트가 반드시 실패하도록 구조 개선.
     - 입고(`POST /api/v2/stock-receipts`), 출고(`POST /api/v2/inventory/movements`), 이동(`POST /api/v2/inventory/movements`) 테스트에서 `x-company-id === '11111111-1111-4111-8111-111111111111'` 단언 및 `postCalls.length === 1` 단언 추가.
     - `it.each` 3건 (빈 품목+수량 5 / 품목+수량 0 / 품목+수량 -1)에 대해 각각 POST 호출이 0건임을 검증.
     - 수량 `'1e309'` 입력 시 `Number.isFinite` 검증을 통해 POST가 차단됨(POST 0건)을 단언.
     - 첫 POST 네트워크 실패 후 재클릭 시 두 요청에 전달된 `Idempotency-Key` 헤더가 동일하게 유지됨을 검증.
   - `TransactionsContent.ui.test.tsx` & `BranchTransferContent.ui.test.tsx`:
     - 저장 성공 시 `onSuccess` 콜백으로 수불 패널이 리프레시되어 `/api/v2/r/stock-movements` GET 호출 횟수가 증가하고, 화면에 신규 생성된 수불번호(예: `MOV-20261109-001`, `TRF-20261109-001`)가 즉시 렌더링됨을 검증.
2. **창고 폼 스코프 바인딩 (`StockMovementForm.tsx`, `BranchTransferForm.tsx`)**:
   - `const scope = useWarehouseScope()`를 호출하여 `companyId: scope.companyId, branchId: scope.branchId`를 `v2Mutate` 페이로드에 명시적으로 전달.
   - `disabled={!isValid || isSubmitting || !scope.enabled}` 조건 추가로 스코프 미확정/비활성 상태에서의 제출 차단.
3. **멱등키(`Idempotency-Key`) 재사용 로직**:
   - `idempotencyKeyRef` 및 `lastInputRef`를 선언하여 직전 제출 입력 서명과 일치하는 재제출(에러 발생 후 재시도)의 경우 동일한 UUID 멱등키를 재사용.
   - 제출 성공 시 또는 입력값 변경 시 멱등키 초기화.
4. **사이드바 메뉴 권한 가드 일원화 (`SidebarFooterNav.tsx`)**:
   - `canManageSettings` 판정을 `hasPermission(appUser, 'canManageSettings')` 호출로 교체하여 `src/utils/permissions/clientPermissions.ts` 표준 RBAC 함수와 완벽 연동.
   - 지점 직원 은닉 및 관리자 노출 테스트 3건 전원 통과.
5. **다국어(i18n) 키 15건 정규 등록 및 정리**:
   - `출발 위치와 도착 위치가 같을 수 없습니다.`, `재고 이동 처리 중 오류가 발생했습니다.`, `지점/창고 간 재고 이동`, `출발 위치 선택`, `도착 위치 선택`, `재고 이동 실행`, `신규 입고 등록`, `신규 출고 등록`, `입고 위치`, `출고 위치`, `위치 선택`, `입출고 관리`, `입고 등록`, `출고 등록`, `엑셀 붙여넣기·오프라인 동기화는 준비 중입니다.` 15개 키를 `src/locales/ko.json` 및 `src/locales/en.json`에 추가.
   - 미참조 죽은 파일인 `src/i18n/warehouseMessages.ts` 삭제 (`node scripts/check_i18n.js` exit code 0 확인).

## 3. 검증 결과 요약
- **타입 검사 (`npx tsc --noEmit`)**:
  - 결과: exit code 0 (오류 0건)
- **UI 단위 테스트 (`npx vitest run -c vitest.ui.config.mts`)**:
  - `src/components/sidebar/__tests__/SidebarFooterNav.ui.test.tsx`: 3 passed
  - `src/components/warehouse/__tests__/StockMovementForm.ui.test.tsx`: 7 passed
  - `src/components/warehouse/__tests__/BranchTransferForm.ui.test.tsx`: 8 passed
  - `src/components/warehouse/__tests__/TransactionsContent.ui.test.tsx`: 2 passed
  - `src/components/warehouse/__tests__/BranchTransferContent.ui.test.tsx`: 2 passed
  - 합계: 5개 파일 22개 테스트 전체 통과 (exit code 0)
- **권한 유틸 단위 테스트 (`npx vitest run src/utils/permissions/clientPermissions.test.ts`)**:
  - 1개 파일 22개 테스트 전체 통과 (exit code 0)
- **다국어 래칫 검사 (`node scripts/check_i18n.js`)**:
  - 결과: exit code 0 (`✅ [i18n-checker] All i18n checks passed cleanly!`)

## 4. E2E 핵심 경로 연계 메모 (`A:/lanes/pgr22-e2ecp/tests/e2e/critical`)
- `stock-flow.spec.ts`:
  - 화면 내 `입고 등록` 버튼 → `품목`, `입고 위치`, `입고 수량` → `입고 확정` (`POST /api/v2/stock-receipts`, `x-company-id` 헤더 동봉) 정상 연결 확인.
  - `출고 등록` 버튼 → `품목`, `출고 위치`, `출고 수량` → `출고 확정` (`POST /api/v2/inventory/movements`, `x-company-id` 헤더 동봉) 정상 연결 확인.
- `branch-transfer.spec.ts`:
  - 화면 내 `품목`, `출발 위치`, `도착 위치`, `이동 수량` → `재고 이동 실행` (`POST /api/v2/inventory/movements`, `TRANSFER`, `x-company-id` 헤더 동봉) 정상 연결 확인.
- `login-menu.spec.ts`:
  - `SidebarFooterNav`에서 `hasPermission(appUser, 'canManageSettings')` 가드 정상 동작하여 권한 없는 지점 직원에게는 설정 메뉴 은닉, 본사 관리자에게는 정상 노출 확인.
