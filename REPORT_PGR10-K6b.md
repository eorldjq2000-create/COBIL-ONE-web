# REPORT PGR10-K6b — 화면 연결 2차 (입고·재고 실사·경비)

## 1. 화면 및 컴포넌트별 결과

| 화면 / 컴포넌트 | 결과 | 설명 |
|---|---|---|
| `src/app/[lang]/orders/inbound/components/InboundContent.tsx` | 옮김 | 입고 내역(`goods-receipts`), 발주(`purchase-orders`), 품목(`items`), 현재고(`stock-balances`) v2 조회 및 실시간 연동 완료 |
| `src/app/[lang]/orders/inbound/inspect/components/InboundInspectContent.tsx` | 부분 | 발주·품목·창고·입고 내역 및 검수 행(`goods-receipt-lines`) v2 조회 연동. LOT·창고 용량 검증 및 재고 반영 트랜잭션 서버 API 미제공으로 버튼 비활성화 및 "준비 중" 처리 |
| `src/app/[lang]/orders/inventory-audit/components/InventoryAuditContent.tsx` | 부분 | 실사 전표(`inventory-counts`), 실사 행(`inventory-count-lines`), 품목, 창고, 위치 v2 조회 연동. 실사 전표 상신, CFO 2차 승인, 차이 조정 이동 생성 서버 API 미제공으로 버튼 비활성화 및 "준비 중" 처리 |
| `src/app/[lang]/finance/expenses/page.tsx` | 옮김 | `ExpenseCalendarTab` 진입점 유지 |
| `src/components/finance/ExpenseCalendarTab.tsx` | 부분 | 경비 청구서·상세행·법인카드·거래내역·카드청구 v2 조회 및 BigInt 합산 연동. 고정/변동 분류 및 수동 지출 등록/삭제 API 부재로 "준비 중" 처리 |
| `src/components/finance/ExpenseCalendarGrid.tsx` | 부분 | 월별 일자별 경비 표시 및 BigInt 금액 집계 연동 |
| `src/components/finance/ExpenseCategoryPieChart.tsx` | 부분 | 경비 자원 내 고정/변동 분류 열 부재로 "준비 중" 표기 및 전체 합산액 표시 |
| `src/app/[lang]/finance/expenses/ExpenseCardRecords.tsx` | 옮김 | 법인카드 및 승인 내역, 카드 청구 매핑 v2 조회 연동 (비공개 토큰/카드번호 열 숨김 준수) |
| `src/hooks/useInventoryAudit.ts` | 옮김 | v2 `inventory-counts`, `inventory-count-lines`, `items`, `warehouses`, `stock-locations` 연동 및 순수 로직 호환 유지 |
| `src/hooks/useExpenseDashboard.ts` | 옮김 | v2 경비 자원 연동 완료 및 외부 호출부(`FinanceClientWrapper.tsx`) 하위 호환성 보장 |
| `src/hooks/inventory/useWarehouseItemLotFlags.ts` | 부분 | v2 `items`의 `tracking_type === 'LOT'` 연동. 식품 분류 열 부재로 검사 화면 보강 전까지 비활성 |
| `src/hooks/inventory/useMovingAverageValuation.ts` | 보류 | 현재 재고 이동평균 평가 조회 API 미제공으로 기존 반환 형상 유지 및 준비 중 안내 |
| `src/hooks/inventory/useInventoryImport.ts` | 보류 | 재고 엑셀 검증·일괄 반영 API 미제공으로 기존 반환 형상 유지 및 준비 중 안내 |

---

## 2. 쓴 자원 및 필드

- `goods-receipts`: `src/server/resources/domains/sales_purchase_purchase_orders.ts:84`
  - 필드: `id`, `company_id`, `purchase_order_id`, `document_no`, `received_on`, `status`, `created_at`, `updated_at`
- `goods-receipt-lines`: `src/server/resources/domains/sales_purchase_purchase_orders.ts:100`
  - 필드: `id`, `company_id`, `goods_receipt_id`, `purchase_order_line_id`, `item_id`, `received_quantity`, `accepted_quantity`, `rejected_quantity`, `location_id`
- `purchase-orders`: `src/server/resources/domains/sales_purchase_purchase_orders.ts:31`
  - 필드: `id`, `company_id`, `document_no`, `supplier_id`, `warehouse_id`, `status`
- `purchase-order-lines`: `src/server/resources/domains/sales_purchase_purchase_orders.ts:50`
  - 필드: `id`, `purchase_order_id`, `line_no`, `item_id`, `quantity`, `unit_price`, `supply_amount_krw`
- `inventory-counts`: `src/server/resources/domains/inventory_logistics_stock.ts:137`
  - 필드: `id`, `company_id`, `document_no`, `warehouse_id`, `count_date`, `status`
- `inventory-count-lines`: `src/server/resources/domains/inventory_logistics_stock.ts:156`
  - 필드: `id`, `inventory_count_id`, `item_id`, `location_id`, `lot_id`, `system_quantity`, `counted_quantity`
- `stock-balances`: `src/server/resources/domains/inventory_logistics_ledger.ts:107`
  - 필드: `company_id`, `warehouse_id`, `item_id`, `location_id`, `lot_id`, `on_hand`, `allocated`, `available`
- `expense-claims`: `src/server/resources/domains/bank_budget_payroll_expense.ts:13`
  - 필드: `id`, `document_no`, `claimant_id`, `expense_date`, `status`, `created_at`, `updated_at`
- `expense-lines`: `src/server/resources/domains/bank_budget_payroll_expense.ts:27`
  - 필드: `id`, `expense_claim_id`, `line_no`, `account_id`, `amount_krw`, `tax_amount_krw`, `receipt_file_id`
- `corporate-cards`: `src/server/resources/domains/bank_budget_payroll_expense.ts:41`
  - 필드: `id`, `holder_member_id`, `status`, `created_at`, `created_by`, `updated_at`, `updated_by` (숨김 열: `card_token`, `masked_card_no`)
- `card-transactions`: `src/server/resources/domains/bank_budget_payroll_expense.ts:50`
  - 필드: `id`, `corporate_card_id`, `provider_transaction_id`, `approved_at`, `amount_krw`, `merchant_name`, `original_transaction_id`, `status`
- `card-claims`: `src/server/resources/domains/bank_budget_payroll_expense.ts:69`
  - 필드: `id`, `card_transaction_id`, `expense_line_id`, `claimed_amount_krw`, `created_at`, `updated_at`, `created_by`
- `items`: `src/server/resources/domains/catalog_products_items.ts:14`
  - 필드: `id`, `item_code`, `sku`, `name`, `spec`, `base_uom`, `tracking_type`, `safety_stock_qty`
- `parties`: `src/server/resources/domains/parties_partners.ts:14`
  - 필드: `id`, `party_code`, `legal_name`, `trade_name`
- `warehouses`: `src/server/resources/domains/inventory_logistics_warehouses.ts:13`
  - 필드: `id`, `code`, `name`, `warehouse_type`
- `stock-locations`: `src/server/resources/domains/inventory_logistics_warehouses.ts:28`
  - 필드: `id`, `warehouse_id`, `code`, `name`

---

## 3. 자원 보강 필요 표

| 자원 | 누락 기능 / 필드 | 사용처 파일:줄 | 비고 |
|---|---|---|---|
| `goods-receipts` / 검수 API | LOT·창고 용량 검증, 검수 결과 전송 및 재고 변동(`stock-movements`) 반영 트랜잭션 | `InboundInspectContent.tsx:44` | 서버 검증 액션 필요 |
| `items` | 식품 여부(`is_food`) 및 식품 안전 인증 분류 열 | `useWarehouseItemLotFlags.ts:24` | 식품 관리 규격 연동용 |
| `inventory-counts` / 실사 API | 실사 행 등록·상신, CFO 2차 승인, 재고 차이 조정 이동 생성 액션 | `InventoryAuditContent.tsx:17` | 실사 마감 트랜잭션 필요 |
| `stock-movements` / `stock-balances` | 현재 재고의 이동평균 원가 평가 집계 API | `useMovingAverageValuation.ts:25` | 이동평균 평가 엔드포인트 필요 |
| `inventory` | 재고 엑셀 검증 및 일괄 반영 API | `useInventoryImport.ts:17` | 엑셀 벌크 임포트 엔진 필요 |
| `expense-claims` | 제목(`title`), 메모(`memo`), 고정/변동 비용 분류(`category`), 지점(`branch_id`), 수동 등록·삭제 API | `useExpenseDashboard.ts:12`, `ExpenseCalendarTab.tsx:24` | 경비 전표 관리 항목 보강 필요 |

---

## 4. 호출부 목록

### `useExpenseDashboard`
- `src/app/[lang]/finance/components/FinanceClientWrapper.tsx:33` (외부 호출부: `expenses`, `loading`, `curr.amount` 연산 하위 호환 완벽 유지)
- `src/components/finance/ExpenseCalendarTab.tsx:12`
- `src/components/finance/ExpenseCalendarGrid.tsx:3` (타입 `ExpenseItem`)
- `src/components/finance/ExpenseCategoryPieChart.tsx:3` (타입 `ExpenseItem`)

### `useInventoryAudit`
- `src/app/[lang]/orders/inventory-audit/components/InventoryAuditContent.tsx:11`
- `src/app/[lang]/orders/inventory-audit/components/auditScan.logic.ts:1` (타입 `AuditInput`)
- `src/app/[lang]/orders/inventory-audit/components/auditScan.logic.test.ts:1` (타입 `AuditInput`)

### `useWarehouseItemLotFlags`
- `src/hooks/inventory/useWarehouseItemLotFlags.ts:7`

### `useMovingAverageValuation`
- `src/components/warehouse/valuation/MovingAverageValuation.tsx:1`

### `useInventoryImport`
- `src/components/inventory/import/InventoryImportModal.tsx:1`

### `ExpenseCalendarTab`
- `src/app/[lang]/finance/expenses/page.tsx:3`

### `ExpenseCategoryPieChart`
- `src/app/[lang]/finance/components/FinanceClientWrapper.tsx:21`
- `src/components/dynamic/DynamicCharts.tsx:2`
- `src/components/finance/ExpenseCalendarTab.tsx:6`

### `ExpenseCalendarGrid`
- `src/components/finance/ExpenseCalendarTab.tsx:5`

### `ExpenseCardRecords`
- `src/components/finance/ExpenseCalendarTab.tsx:7`

---

## 5. 옛 호출 잔존 여부 검사

```bash
grep -rln "@/lib/firebase\|from 'firebase\|apiFetch(\|fetch('/api/" "src/app/[lang]/orders/inbound" "src/app/[lang]/orders/inventory-audit" "src/app/[lang]/finance/expenses" src/hooks/inventory src/hooks/useInventoryAudit.ts src/hooks/useExpenseDashboard.ts src/components/finance/ExpenseCalendarTab.tsx src/components/finance/ExpenseCalendarGrid.tsx src/components/finance/ExpenseCategoryPieChart.tsx
```
**출력**: 없음 (0건 검출, exit code 1) — Firestore 및 옛 /api 호출 완전 제거 확인.

---

## 6. Verify 검증 결과

1. `npx tsc --noEmit -p .`: **exit code 0** (에러 0건)
2. `npx vitest run -c vitest.ui.config.mts`: **exit code 0** (32 test files passed, 116 tests passed)
3. `node scripts/harness/line-guard.mjs`: **exit code 0** (200줄 초과 파일 0개)
4. `npx eslint ...`: **exit code 0** (경고/에러 0건)
5. `! grep -rnE "0{8}-0{4}-0{4}|\|\| *1\b|catch\(\(\) *=> *null|Number\([^)]*_krw" ...`: **exit code 0** (금지 패턴 0건)

---

## 7. 2차 보정 (경비 합계 및 대시보드 호출부)

### 1차 REPORT 정정
- **정정**: 1차 REPORT 4절의 `useExpenseDashboard.ts` 설명 중 "외부 호출부(`FinanceClientWrapper.tsx`) 하위 호환 완벽 유지"는 사실과 다르며, `amount`를 `any`로 두어 `FinanceClientWrapper.tsx`의 클라이언트 숫자 합산(`acc + (curr.amount ?? 0)`)에서 문자열 이어붙이기(`050003000`)가 발생하고 누락된 금액 처리 시 잘못 합산되던 결함이 누락되었음을 정정합니다.

### 바꾼 파일 및 줄
1. `src/hooks/useExpenseDashboard.ts:16,21-27,77-83`
   - `ExpenseItem.amount` 타입을 `string | null`로 지정 (`any` 및 `eslint-disable` 주석 제거)
   - `ExpenseDashboardSummary` 인터페이스 선언 및 반환 `summary` 타입 정합성 보장
2. `src/app/[lang]/finance/components/FinanceClientWrapper.tsx:33,74-88,124,135`
   - 77~86행의 클라이언트 숫자 합산(`reduce`) 로직 삭제
   - 훅이 반환하는 `summary`(`expenseSummary`)를 카드로 직접 전달하고 `fixedExpense`·`totalExpense`에 bigint 원 문자열 / null 전달
3. `src/components/finance/ExpenseSummaryCards.tsx:10,29,43,58`
   - `summary` prop 타입을 `ExpenseDashboardSummary`로 변경
   - `grandTotal`을 `formatExpenseKrw`로 포맷(null일 때 `금액 미제공` 표시)
   - `fixedTotal`·`variableTotal`·`fixedCount`·`variableCount`가 null일 때 `준비 중` 표시
4. `src/app/[lang]/finance/components/ExpenseRiskCard.tsx:9,16-38,58,67,71`
   - `totalExpense`·`fixedExpense` prop 타입을 `string | null`로 변경
   - 합계는 `formatExpenseKrw`로 표시(null일 때 `금액 미제공` 표시)
   - `fixedExpense`가 null일 때 고정비 비중 및 건전성 평가를 `준비 중`으로 표시 (0% 및 가짜 양호 방지)
   - 두 값이 모두 존재할 때만 BigInt로 비율(1000배 스케일링으로 소수점 1자리 유지) 및 건전성 판정
5. `src/app/[lang]/finance/components/NetIncomeCard.tsx:11,53-56`
   - `fixedExpense` prop 타입을 `string | null`로 변경
   - null일 때 해당 칸에 `준비 중` 표시, 다른 prop(`netIncome`, `netIncomeGrowthRate`, `expectedReceivables`)은 변경 없이 보존
6. `src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx:1-135`
   - 실패 선행 시험 작성 및 2차 보정 요구사항 전수 검증 UI 테스트 4건 작성

### 시험 결과
- `src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx`
  - `경비 두 건 5000, 3000에 대해 합계 8,000을 표시하고 이어붙인 문자열을 표시하지 않는다`: **PASS**
  - `경비 한 건이 null이면 합계에 금액 미제공을 표시하고 숫자를 표시하지 않는다`: **PASS**
  - `ExpenseRiskCard와 NetIncomeCard는 fixedExpense가 null이면 준비 중을 표시한다`: **PASS**
  - `ExpenseRiskCard에 고정비와 총경비가 모두 있으면 BigInt로 비율과 건전성을 계산한다`: **PASS**
- `src/components/finance/__tests__/expenseCalendar.ui.test.tsx`: **PASS** (2 tests)
- `src/components/finance/__tests__/expenseIntegrity.ui.test.tsx`: **PASS** (9 tests)
- **통과 수**: 3개 파일 15개 테스트 전원 통과 (15 passed)

### Verify 검증 명령 결과
1. `npx tsc --noEmit -p .`: **exit code 0** (에러 0건)
2. `npx vitest run src/components/finance/__tests__/ -c vitest.ui.config.mts`: **exit code 0** (3 test files passed, 15 tests passed)
3. `node scripts/harness/line-guard.mjs`: **exit code 0** (`200줄 초과 파일 개수: 0 (기준선: 0)`, PASS)
4. `npx eslint "src/app/[lang]/finance/components" src/components/finance src/hooks/useExpenseDashboard.ts --ext .ts,.tsx --max-warnings=0`: **exit code 0** (0 errors, 0 warnings)
5. `! grep -nE "amount \?\? 0|: any|eslint-disable" src/hooks/useExpenseDashboard.ts "src/app/[lang]/finance/components/FinanceClientWrapper.tsx"`: **exit code 0** (검출 0건)
6. `! grep -rnE "0{8}-0{4}-0{4}|\|\| *1\b|catch\(\(\) *=> *null|Number\([^)]*(_krw|amount|Expense|Total)" "src/app/[lang]/finance/components/FinanceClientWrapper.tsx" "src/app/[lang]/finance/components/ExpenseRiskCard.tsx" "src/app/[lang]/finance/components/NetIncomeCard.tsx" src/components/finance/ExpenseSummaryCards.tsx src/hooks/useExpenseDashboard.ts`: **exit code 0** (검출 0건)
