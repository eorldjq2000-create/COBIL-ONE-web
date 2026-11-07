---
intent: PGR10-K6b — 화면 연결 2차(입고·재고 실사·경비). 데이터 처리가 있는 훅·파일을 owns 로 잡아 화면 orders/inbound, orders/inbound/inspect, orders/inventory-audit, finance/expenses 의 Firestore·옛 /api 호출을 v2 로 옮긴다.
risk: high
owns:
  - "src/app/[lang]/orders/inbound/**"
  - "src/app/[lang]/orders/inventory-audit/**"
  - "src/app/[lang]/finance/expenses/**"
  - "src/hooks/inventory/**"
  - src/hooks/useInventoryAudit.ts
  - src/hooks/useExpenseDashboard.ts
  - src/components/finance/ExpenseCalendarTab.tsx
  - src/components/finance/ExpenseCalendarGrid.tsx
  - src/components/finance/ExpenseCategoryPieChart.tsx
  - "src/components/finance/__tests__/expense*"
  - vitest.ui.config.mts (include 두 줄만, 이미 있으면 그대로)
  - REPORT_PGR10-K6b.md
owns_source: 클로드 확인(11-08 07:35, rebuild/pgr2-int e998f87c) — 서브에이전트 조사로 데이터 호출 위치 확인. orders/inbound InboundContent.tsx:4·55, InboundInspectContent.tsx:4·54·80, hooks/inventory 의 useWarehouseItemLotFlags.ts:2·useMovingAverageValuation.ts:26, useInventoryAudit.ts:4, useExpenseDashboard.ts:4·93·122(옛 finance expenses 경로), components/finance/ExpenseCalendarTab.tsx:15·37. 대응 자원: sales_purchase_purchase_orders.ts(goods-receipts:84, goods-receipt-lines:100), inventory_logistics_stock.ts(inventory-lots:94, inventory-counts:137, inventory-count-lines:156), inventory_logistics_ledger.ts(stock-movements:76, stock-balances:107), bank_budget_payroll_expense.ts(expense-claims, expense-lines, corporate-cards, card-transactions, card-claims — resource 이름은 bank_budget_payroll_fields.ts:21 에서 snake 를 kebab+s 로 만든다). 1차(rebuild/pgr6-ui5)에서 inbound 를 옮긴 참고 코드가 A:/lanes/pgr6-ui5 에 있다(그대로 복사하지 말고 금지 목록 기준으로 다시 확인, 실시간 키는 goods_receipt·item). components/finance 폴더는 부가세·자금·원장 화면도 쓴다 — 위 3개 파일 밖은 건드리지 마라. hooks/inventory 는 다른 화면이 import 하면 내보내는 이름·반환 모양 유지.
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.ui.config.mts && node scripts/harness/line-guard.mjs && npx eslint "src/app/[lang]/orders/inbound" "src/app/[lang]/orders/inventory-audit" "src/app/[lang]/finance/expenses" src/hooks/inventory src/hooks/useInventoryAudit.ts src/hooks/useExpenseDashboard.ts src/components/finance/ExpenseCalendarTab.tsx src/components/finance/ExpenseCalendarGrid.tsx src/components/finance/ExpenseCategoryPieChart.tsx --ext .ts,.tsx --max-warnings=0 && ! grep -rnE "0{8}-0{4}-0{4}|\|\| *1\b|catch\(\(\) *=> *null|Number\([^)]*_krw" "src/app/[lang]/orders/inbound" "src/app/[lang]/orders/inventory-audit" "src/app/[lang]/finance/expenses" src/hooks/inventory src/hooks/useInventoryAudit.ts src/hooks/useExpenseDashboard.ts src/components/finance/ExpenseCalendarTab.tsx src/components/finance/ExpenseCalendarGrid.tsx src/components/finance/ExpenseCategoryPieChart.tsx --include=*.ts --include=*.tsx --exclude-dir=__tests__
attempt: 1
open:
  - none
---

**먼저 A:/lanes/_K_RULES.md 를 끝의 "금지 목록"까지 읽고 그 규칙·할 일 0~3·REPORT 형식을 그대로 따른다.** REPORT 파일 이름은 REPORT_PGR10-K6b.md. 포그라운드로만, 하위 에이전트 금지, 커밋·push 금지, BOM 없이.

대상 화면: orders/inbound, orders/inbound/inspect, orders/inventory-audit, finance/expenses.
- 입고 검사의 LOT·창고 용량 검증 같은 서버 액션이 없으면 그 단계는 "준비 중" + 자원 보강 필요 표(화면에서 흉내 내지 마라).
- 경비 금액은 bigint 원 문자열 — Number 로 합산하지 말고 BigInt 로. 카드 번호 등 민감 값은 표시하지 마라(자원이 숨기는 열은 화면에도 없다).
- 재고 실사 차이 반영(조정 이동 생성)이 API 로 없으면 "준비 중".
- verify 마지막 grep 은 owns 경로 운영 코드 전체를 본다. 기존 줄이 걸려도 owns 안이면 고쳐라. 문자열을 쪼개 피하지 마라.
