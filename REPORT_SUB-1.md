# REPORT: SUB-1 — 외주 데이터·사급 자재 출고·가공품 입고 API

## 1. 개요 및 구현 내역
- **외주처 및 외주 창고 구조**:
  기존 거래처(`Companies/{cc}/Clients/{id}`)에 `is_subcontractor: true` 플래그 부여 및 외주처 전용 가상 창고(`Companies/{cc}/Inventory_Lists/{id}`, `kind: 'SUBCONTRACTOR'`) 매핑 헬퍼(`warehouseHelper.ts`) 구현.
- **사급 자재 출고 (`POST /orders/[id]/issue`)**:
  본사 창고(`source_warehouse_id`)에서 외주처 창고(`warehouse_id`)로의 재고 이동 시 기존 표준 재고 트랜잭션 서비스(`applyStockChangeInTx` + `createStockTxBuffer()`)를 그대로 재사용하여 LOT 트래킹 및 음수 재고 차단 지원. 발주서 `materials[i].issued_qty` 누계 가산 및 상태 `ISSUED` 전이.
- **가공품 입고 (`POST /orders/[id]/receive`)**:
  가공품 완제품의 본사 창고 입고(`applyStockChangeInTx`) 및 외주처 창고에서의 소요 자재 차감(`(good_qty + defect_qty) * qty_per_unit`)과 손실량(`loss_qty`) 차감 트랜잭션 구현.
- **QMS 입고 검사 연동**:
  `request_qms_inspection: true` 시 기존 QMS 검사 생성 서비스(`createInspection`)를 호출하여 `PENDING_INSPECTION` 생성 및 `SubcontractReceipts.inspection_id` 연동.
- **불변식 및 단위 시험**:
  `issued = consumed + loss + subcontractor_remaining` 재고 보존식 검증, 발주 수량 초과 입고 시 `409 RECEIPT_EXCEEDS_ORDER` 거절, 출고 후 취소 시 `409 CANNOT_CANCEL_ISSUED` 거절 단위 시험 100% 통과.

---

## 2. 수정 및 생성 파일 목록 (`owns` 대조)
- `src/lib/production/subcontract/types.ts` (71줄)
- `src/lib/production/subcontract/subcontractNumber.ts` (12줄)
- `src/lib/production/subcontract/subcontractInvariants.ts` (77줄)
- `src/lib/production/subcontract/subcontractInvariants.test.ts` (74줄)
- `src/services/production/subcontract/warehouseHelper.ts` (46줄)
- `src/services/production/subcontract/orderService.ts` (154줄)
- `src/services/production/subcontract/orderService.test.ts` (67줄)
- `src/services/production/subcontract/issueService.ts` (179줄)
- `src/services/production/subcontract/issueService.test.ts` (73줄)
- `src/services/production/subcontract/receiveService.ts` (122줄)
- `src/services/production/subcontract/receiveService.parts.ts` (120줄)
- `src/services/production/subcontract/receiveService.test.ts` (90줄)
- `src/services/production/subcontract/testHelpers.ts` (81줄)
- `src/app/api/production/subcontract/orders/route.ts` (78줄)
- `src/app/api/production/subcontract/orders/[id]/route.ts` (31줄)
- `src/app/api/production/subcontract/orders/[id]/issue/route.ts` (59줄)
- `src/app/api/production/subcontract/orders/[id]/receive/route.ts` (65줄)
- `src/app/api/production/subcontract/orders/[id]/cancel/route.ts` (39줄)

---

## 3. 검증 결과 (`verify`)
```
npx.cmd vitest run src/lib/production/subcontract src/services/production/subcontract
✓ src/lib/production/subcontract/subcontractInvariants.test.ts (5 tests)
✓ src/services/production/subcontract/orderService.test.ts (3 tests)
✓ src/services/production/subcontract/issueService.test.ts (2 tests)
✓ src/services/production/subcontract/receiveService.test.ts (2 tests)
Test Files: 4 passed
Tests: 12 passed
Exit code: 0
```
- `node scripts/harness/error-leak-guard.mjs`: 매치 건수 94 (기준선 94) PASS
- `node scripts/harness/kst-guard.mjs`: 실측치 A=82 <= 84 PASS
- `node scripts/harness/modal-portal-guard.mjs`: 0 unportaled modal elements PASS
- `npx.cmd eslint --ext .ts,.tsx --max-warnings 0 src/lib/production/subcontract src/services/production/subcontract src/app/api/production/subcontract`: 0 warnings PASS
- 파일 길이 검사: 모든 파일 <= 179줄 (규격 <= 199줄 충족)

---

## 4. 미수행 및 범위 밖 항목
- `src/locales/ko.json` 및 `scripts/harness/baseline.json`: 서브에이전트 간 충돌 방지를 위해 직접 수정하지 않고 신규 키 목록을 최종 보고에 전달.
- QMS 검사 서비스: QMS 모듈 활성화 시 자동 연동되며 비활성화 환경에서는 graceful fallback 처리.
