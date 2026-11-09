# PGR24-ISCR 실행 보고서

## 1. 개요 및 계약 이행
- **계약 ID**: PGR24-ISCR
- **목표**: 재고 입출고 생성 화면(`TransactionsContent`) 및 창고 재고 이동 화면(`BranchTransferContent`)을 기존 v2 API(`/api/v2/stock-receipts`, `/api/v2/inventory/movements`)에 실제 연결하고, 시스템설정 메뉴를 권한이 있는 사용자에게만 노출하도록 사이드바(`SidebarFooterNav`) 가드 적용.
- **소유권(owns)**:
  - `src/components/warehouse/TransactionsContent.tsx`
  - `src/components/warehouse/BranchTransferContent.tsx`
  - `src/components/warehouse/StockMovementForm.tsx`
  - `src/components/warehouse/BranchTransferForm.tsx`
  - `src/components/warehouse/__tests__/**`
  - `src/components/sidebar/SidebarFooterNav.tsx`
  - `src/components/sidebar/__tests__/**`
  - `src/i18n/**`
  - `REPORT_PGR24-ISCR.md`
- **외부 파일 변경**: 0건 (모든 변경이 `owns` 범위 내 엄격 준수)

## 2. 작업 내역
1. **실패하는 UI 테스트 선행 작성 (TDD)**:
   - `src/components/sidebar/__tests__/SidebarFooterNav.ui.test.tsx`: 지점 직원(`role: 'staff'`, 설정 권한 없음)에게 시스템설정 메뉴가 노출되지 않고, 회사 관리자(`role: 'master'`) 및 설정 권한자에게만 노출되는지 검증 (최초 실패 확인 후 구현).
   - `src/components/warehouse/__tests__/StockMovementForm.ui.test.tsx`: 품목, 위치, 수량, 유형(입고/출고) 입력 검증, 유효하지 않은 수량(0, 음수, 빈값) 전송 차단, 멱등키 헤더 전송 및 성공 콜백 검증.
   - `src/components/warehouse/__tests__/BranchTransferForm.ui.test.tsx`: 출발/도착 위치, 품목, 수량 입력 후 이동 실행, 출발-도착 동일 위치 차단, 연타 방지(중복 호출 억제) 검증.
   - `src/components/warehouse/__tests__/TransactionsContent.ui.test.tsx`: 입출고 화면 전환 및 입고 등록/출고 등록 폼 노출 연동 검증.
   - `src/components/warehouse/__tests__/BranchTransferContent.ui.test.tsx`: 재고이동 화면 내 인라인 이동 폼 및 수불 패널 연동 검증.
2. **사이드바 메뉴 권한 가드(`SidebarFooterNav.tsx`)**:
   - `canManageSettings` 플래그를 도입하여 회사 마스터/관리자 및 `custom_permissions.canManageSettings === true` 보유자에게만 시스템설정 링크 렌더링.
3. **입출고 등록 폼(`StockMovementForm.tsx`) & 입출고 화면(`TransactionsContent.tsx`)**:
   - '준비 중' 안내 중 입출고 생성 부분을 실제 동작하는 입력 폼으로 교체 (엑셀 붙여넣기 및 오프라인 동기화 안내만 유지).
   - 입고(`RECEIPT`) 시 `POST /api/v2/stock-receipts`, 출고(`ISSUE`) 시 `POST /api/v2/inventory/movements` 멱등키와 함께 전송.
4. **창고 재고 이동 폼(`BranchTransferForm.tsx`) & 이동 화면(`BranchTransferContent.tsx`)**:
   - '준비 중' 안내를 실제 동작하는 지점/창고 간 재고 이동 인라인 폼으로 전면 교체.
   - `POST /api/v2/inventory/movements` (`movement_type: 'TRANSFER'`) 멱등키와 함께 전송.
5. **다국어(i18n) 사전 키 구성(`src/i18n/warehouseMessages.ts`)**:
   - 신규 UI 라벨 및 에러 메시지(한국어, 영어) 키 매핑 추가.

## 3. 검증 결과
- **타입 검사 (`npx tsc --noEmit`)**: exit code 0 (오류 없음)
- **UI 단위 테스트 (`npx vitest run -c vitest.ui.config.mts`)**: 5개 테스트 파일 11개 테스트 전체 통과 (exit code 0)
  - `src/components/sidebar/__tests__/SidebarFooterNav.ui.test.tsx`: 3 passed
  - `src/components/warehouse/__tests__/StockMovementForm.ui.test.tsx`: 3 passed
  - `src/components/warehouse/__tests__/BranchTransferForm.ui.test.tsx`: 3 passed
  - `src/components/warehouse/__tests__/TransactionsContent.ui.test.tsx`: 1 passed
  - `src/components/warehouse/__tests__/BranchTransferContent.ui.test.tsx`: 1 passed

## 4. E2E 핵심 경로 연계 메모 (`A:/lanes/pgr22-e2ecp/tests/e2e/critical`)
- `stock-flow.spec.ts`: 화면 내 `입고 등록` -> `품목`, `입고 위치`, `입고 수량` -> `입고 확정` (`/api/v2/stock-receipts`), `출고 등록` -> `품목`, `출고 위치`, `출고 수량` -> `출고 확정` (`/api/v2/inventory/movements`)의 라벨 및 버튼 역할이 100% 일치하도록 구현됨.
- `branch-transfer.spec.ts`: 화면 내 `품목`, `출발 위치`, `도착 위치`, `이동 수량` -> `재고 이동 실행` (`/api/v2/inventory/movements`, `TRANSFER`)의 라벨 및 버튼 역할이 100% 일치하도록 구현됨.
- `login-menu.spec.ts`: 관리자 로그인 시 시스템설정 메뉴 노출, 지점 직원 로그인 시 시스템설정 메뉴 미노출 기대 조건 완비.
