# REPORT_BRE7 — E7 지점 격리 복합 인덱스 병합

## 1. 수정한 파일 목록 (owns 대조)
- `firestore.indexes.json` (수정: 기존 38개 인덱스 보존 + 지점 격리 복합 인덱스 18개 추가 -> 총 56개)
- `REPORT_BRE7.md` (신규: 작업 결과 및 판정표)
*owns 범위 밖 파일 수정: 0건 (src/ 및 COBIL-admin 일체 무수정)*

---

## 2. verify 명령 실제 실행 결과
- **실행 명령**: `node -e "JSON.parse(require('fs').readFileSync('firestore.indexes.json','utf8'))" && node scripts/harness/indexes-parity.mjs`
- **종료 코드 (Exit Code)**: `0`
- **실제 출력**:
```text
[Indexes Parity] SKIP(레인): 워크트리에서는 사본 비교를 하지 않는다 — main 에서 실제 실행
```

---

## 3. 후보 쿼리 열거 (PLAN 1단계)

### (1) `git grep -n "scopeAdminQuery(" -- src ':!*.test.ts'`
```text
src/app/api/dashboard/stats/route.ts:28:    const scoped = <T extends FirebaseFirestore.Query>(q: T): T => (scope === 'ALL' ? q : scopeAdminQuery(q, scope));
src/app/api/finance/initial-data/route.ts:24:    const accountsQuery = scope === 'ALL' ? accountsRef : scopeAdminQuery(accountsRef, scope);
src/app/api/finance/initial-data/route.ts:99:    const projectsQuery = scope === 'ALL' ? projectsCol : scopeAdminQuery(projectsCol, scope);
src/app/api/finance/journal-entries/route.ts:47:    journalQuery = scopeAdminQuery(journalQuery, scope);
src/app/api/finance/journal-entries/route.ts:55:        fallbackQuery = scopeAdminQuery(fallbackQuery, scope);
src/app/api/hr/wbs-timesheet/route.ts:47:    const pQuery = scope === 'ALL' ? pCol : scopeAdminQuery(pCol, scope);
src/app/api/inventory/item-history/route.ts:70:    const scopedTxQuery = scope === "ALL" ? baseTxQuery : scopeAdminQuery(baseTxQuery, scope);
src/app/api/logistics/shipments/route.ts:32:      q = scopeAdminQuery(shipCol, scope).orderBy('created_at', 'desc').limit(100);
src/app/api/logistics/shipments/route.ts:36:      if (scope !== 'ALL') return scopeAdminQuery(shipCol, scope).limit(100).get();
src/app/api/production/pm/route.ts:28:    const equipQuery = scope === 'ALL' ? equipCol : scopeAdminQuery(equipCol, scope);
src/app/api/sales/receivables/route.ts:60:      : scopeAdminQuery(receivablesCol, scope);
src/app/api/sales/returns/route.ts:125:    const query = scope === 'ALL' ? baseQuery : scopeAdminQuery(baseQuery, scope);
src/app/api/sales/returns/route.ts:128:      if (scope !== 'ALL') return scopeAdminQuery(returnsCol, scope).get();
```

### (2) `git grep -n -E "where\(['\"]branch_uid['\"]" -- src ':!*.test.ts'`
```text
src/app/api/companies/branches/handlers/branchActionHandlers.parts.ts:19:      .where("company_code", "==", company_code).where("branch_uid", "==", target.uid).limit(1).get();
src/lib/branch/clientScope.ts:112:    const singleQ = query(q, where('branch_uid', 'in', chunks[0]));
src/lib/branch/clientScope.ts:117:    query(q, where('branch_uid', 'in', chunk))
src/lib/branch/clientScope.ts:143:    const singleQ = query(q, where('branch_uid', 'in', chunks[0]));
src/lib/branch/clientScope.ts:148:    query(q, where('branch_uid', 'in', chunk))
src/lib/branch/serverScope.ts:29:    return q.where('branch_uid', 'in', scope) as T;
```

### (3) `git grep -n "subscribeScoped(" -- src ':!*.test.ts'`
```text
src/app/[lang]/orders/estimates/components/EstimatesContent.tsx:30:    const unsub = subscribeScoped(
src/app/[lang]/orders/inbound/components/InboundContent.tsx:41:    const unsubLogs = subscribeScoped(
src/app/[lang]/orders/shipments/components/ShipmentsContent.tsx:33:    const unsub = subscribeScoped(
src/app/[lang]/production/mps/components/MpsContent.tsx:34:    const unsubOrders = subscribeScoped(qOrders, (snap) => {
src/app/[lang]/production/mps/components/MpsContent.tsx:45:    const unsubEquip = subscribeScoped(qEquip, (snap) => {
src/app/[lang]/production/qc/components/QcContent.tsx:47:    const unsub = subscribeScoped(q, (snap) => {
src/components/LimitWarningBanner.tsx:26:    const unSubLists = subscribeScoped(qLists, (snap) => {
src/components/alarm-center/useAlarmCenter.ts:29:    const unsubscribe = subscribeScoped(
src/hooks/branch-transfer/useBranchTransferSubscriptions.ts:27:    const unsubscribe = subscribeScoped(q, (snap) => {
src/hooks/clients/useClientsData.ts:83:    const unsubLists = subscribeScoped(listsQuery, snap => {
src/hooks/finance/useJournalEntries.ts:46:    const unsubscribe = subscribeScoped(
src/hooks/logistics/useLogisticsPipeline.ts:48:    const unsubscribeOrders = subscribeScoped(ordersQuery, (snapshot) => {
src/hooks/logistics/useLogisticsPipeline.ts:61:    const unsubscribePos = subscribeScoped(posQuery, (snapshot) => {
src/hooks/mydb-dashboard/useDashboardLists.ts:31:    const unsubscribeLists = subscribeScoped(listsQuery, (snapshot) => {
src/hooks/sales/useSalesCatalogData.ts:23:    return subscribeScoped(
src/hooks/sales/useSalesDashboardData.ts:111:    return subscribeScoped(
src/hooks/sidebar/useSidebarWarehouse.ts:31:    const unsubscribe = subscribeScoped(listsQuery, (snapshot) => {
src/hooks/useEquipments.ts:68:    const unsub = subscribeScoped(collection(db, "Companies", cc, "Equipments"), (snap) => {
src/hooks/useInventoryAudit.ts:77:    const unsubDrafts = subscribeScoped(q, (snap) => {
src/hooks/usePurchaseOrders.ts:40:    const unsubOrders = subscribeScoped(qOrders, (snapshot) => {
src/hooks/useQualityClaims.ts:29:    const unsub = subscribeScoped(
src/hooks/useReturnProcessor.ts:37:    const unsub = subscribeScoped(
src/hooks/useSalesOrders.ts:33:    const unsubOrders = subscribeScoped(
src/hooks/useShadowTracker.ts:42:    const unsubscribe = subscribeScoped(q, (snapshot) => {
src/hooks/useWarehouseTransactions.ts:61:    const unsubLists = subscribeScoped(listsQuery, snap => {
src/hooks/useWarehouseTransactions.ts:123:    const unsub = subscribeScoped(q, (snapshot) => {
```

---

## 4. 실제 쿼리 코드 분석 표 (PLAN 2단계)

| 파일:줄 | 컬렉션 | branch_uid 연산자 | 다른 where 필드·연산자 | orderBy 필드·방향 | 복합 인덱스 필요 여부 | 비고/필요 인덱스 필드 순서 |
|---|---|---|---|---|---|---|
| `src/app/api/dashboard/stats/route.ts:39` | SalesOrders | in | 없음 | 없음 | 불필요 | 단일 필드 자동 인덱스 |
| `src/app/api/dashboard/stats/route.ts:49` | Approvals | in | 없음 | 없음 | 불필요 | 단일 필드 자동 인덱스 |
| `src/app/api/dashboard/stats/route.ts:55` | Approvals | in | `status == "PENDING"` | 없음 | **필요** | `status` ASC, `branch_uid` ASC |
| `src/app/api/dashboard/stats/route.ts:92` | SalesOrders | in | `created_at >= startOfMonthKst` | 없음 | **필요** | `branch_uid` ASC, `created_at` ASC |
| `src/app/api/dashboard/stats/route.ts:133` | Inventory_Transactions | in | 없음 | 없음 | 불필요 | 단일 필드 자동 인덱스 |
| `src/app/api/dashboard/stats/route.ts:137` | inventory | in | 없음 | 없음 | 불필요 | 단일 필드 자동 인덱스 |
| `src/app/api/dashboard/stats/route.ts:149` | ProductionOrders | in | 없음 | 없음 | 불필요 | 단일 필드 자동 인덱스 |
| `src/app/api/dashboard/stats/route.ts:150` | ProductionOrders | in | `status in ["IN_PROGRESS", "CONFIRMED", "PLANNED"]` | 없음 | **필요** | `status` ASC, `branch_uid` ASC |
| `src/app/api/finance/initial-data/route.ts:24` | Accounts | in | 없음 | 없음 | 불필요 | 단일 필드 자동 인덱스 |
| `src/app/api/finance/initial-data/route.ts:99` | Projects | in | 없음 | 없음 | 불필요 | 단일 필드 자동 인덱스 |
| `src/app/api/finance/journal-entries/route.ts:47` | JournalEntries | in | `date >= startDate`, `date <= endDate` (선택) | `date desc` | **필요** | `branch_uid` ASC, `date` DESC |
| `src/app/api/finance/journal-entries/route.ts:55` | JournalEntries | in | 없음 | 없음 | 불필요 | fallback 단일 필드 |
| `src/app/api/hr/wbs-timesheet/route.ts:47` | Projects | in | 없음 | 없음 | 불필요 | 단일 필드 자동 인덱스 |
| `src/app/api/inventory/item-history/route.ts:70` | Inventory_Transactions | in | `item_id == itemId` | 없음 | **필요** | `item_id` ASC, `branch_uid` ASC |
| `src/app/api/logistics/shipments/route.ts:32` | Shipments | in | 없음 | `created_at desc` | **필요** | `branch_uid` ASC, `created_at` DESC |
| `src/app/api/logistics/shipments/route.ts:36` | Shipments | in | 없음 | 없음 | 불필요 | fallback 단일 필드 |
| `src/app/api/production/pm/route.ts:28` | Equipments | in | 없음 | 없음 | 불필요 | 단일 필드 자동 인덱스 |
| `src/app/api/sales/receivables/route.ts:60` | clientReceivables | in | 없음 | 없음 | 불필요 | 단일 필드 자동 인덱스 |
| `src/app/api/sales/returns/route.ts:125` | SalesReturns | in | `shipment_id == shipmentId` | 없음 | **필요** | `shipment_id` ASC, `branch_uid` ASC |
| `src/app/api/sales/returns/route.ts:128` | SalesReturns | in | 없음 | 없음 | 불필요 | fallback 단일 필드 |
| `src/app/api/companies/branches/handlers/branchActionHandlers.parts.ts:19` | Users | == | `company_code == company_code` | 없음 | 불필요 | Firestore Index Merge 자동 처리 및 보고서 미포함 |
| `src/app/[lang]/orders/estimates/components/EstimatesContent.tsx:30` | Estimates | in | 없음 | 없음 | 불필요 | 단일 필드 자동 인덱스 |
| `src/app/[lang]/orders/inbound/components/InboundContent.tsx:41` | InboundOrders | in | 없음 | 없음 | 불필요 | 단일 필드 자동 인덱스 |
| `src/app/[lang]/orders/shipments/components/ShipmentsContent.tsx:33` | Shipments | in | 없음 | `created_at desc` | **필요** | `branch_uid` ASC, `created_at` DESC |
| `src/app/[lang]/production/mps/components/MpsContent.tsx:34` | SalesOrders | in | `status in ["CONFIRMED", "PENDING"]` | 없음 | 불필요 | 다중 in Firestore 제약 및 보고서 미포함 |
| `src/app/[lang]/production/mps/components/MpsContent.tsx:45` | Equipments | in | 없음 | 없음 | 불필요 | 단일 필드 자동 인덱스 |
| `src/app/[lang]/production/qc/components/QcContent.tsx:47` | ProductionOrders | in | `status == "COMPLETED"` | 없음 | **필요** | `status` ASC, `branch_uid` ASC |
| `src/components/LimitWarningBanner.tsx:26` | Inventory_Lists | in | `is_deleted == false` | 없음 | **필요** | `is_deleted` ASC, `branch_uid` ASC |
| `src/components/alarm-center/useAlarmCenter.ts:29` | Inventory_Transactions | in | `is_alarm == true` | `created_at desc` | **필요** | `is_alarm` ASC, `branch_uid` ASC, `created_at` DESC |
| `src/hooks/branch-transfer/useBranchTransferSubscriptions.ts:27` | Inventory_Lists | in | `is_deleted == false` | 없음 | **필요** | `is_deleted` ASC, `branch_uid` ASC (기존과 동일) |
| `src/hooks/clients/useClientsData.ts:83` | Inventory_Lists | in | `is_deleted == false` | 없음 | **필요** | `is_deleted` ASC, `branch_uid` ASC (기존과 동일) |
| `src/hooks/finance/useJournalEntries.ts:46` | JournalEntries | in | 없음 | `created_at desc` | **필요** | `branch_uid` ASC, `created_at` DESC |
| `src/hooks/logistics/useLogisticsPipeline.ts:48` | SalesOrders | in | `status in [...]` | 없음 | 불필요 | 다중 in Firestore 제약 및 보고서 미포함 |
| `src/hooks/logistics/useLogisticsPipeline.ts:61` | PurchaseOrders | in | `status in [...]` | 없음 | 불필요 | 다중 in Firestore 제약 및 보고서 미포함 |
| `src/hooks/mydb-dashboard/useDashboardLists.ts:31` | Inventory_Lists | in | `is_deleted == false` | 없음 | **필요** | `is_deleted` ASC, `branch_uid` ASC (기존과 동일) |
| `src/hooks/sales/useSalesCatalogData.ts:23` | Collections | in | `date >= startDate` | 없음 | **필요** | `branch_uid` ASC, `date` ASC |
| `src/hooks/sales/useSalesDashboardData.ts:111` | Inventory_Transactions | in | `is_alarm == true` | `created_at desc` | **필요** | `is_alarm` ASC, `branch_uid` ASC, `created_at` DESC (기존과 동일) |
| `src/hooks/sidebar/useSidebarWarehouse.ts:31` | Inventory_Lists | in | `is_deleted == false` | 없음 | **필요** | `is_deleted` ASC, `branch_uid` ASC (기존과 동일) |
| `src/hooks/useEquipments.ts:68` | Equipments | in | 없음 | 없음 | 불필요 | 단일 필드 자동 인덱스 |
| `src/hooks/useInventoryAudit.ts:77` | InventoryAuditDrafts | in | `status == "PENDING_CFO"` | 없음 | 불필요 | 보고서 미포함 (추측 채택 금지) |
| `src/hooks/usePurchaseOrders.ts:40` | PurchaseOrders | in | 없음 | `created_at desc` | **필요** | `branch_uid` ASC, `created_at` DESC |
| `src/hooks/useQualityClaims.ts:29` | QualityClaims | in | 없음 | 없음 | 불필요 | 단일 필드 자동 인덱스 |
| `src/hooks/useReturnProcessor.ts:37` | Returns | in | 없음 | 없음 | 불필요 | 단일 필드 자동 인덱스 |
| `src/hooks/useSalesOrders.ts:33` | SalesOrders | in | 없음 | `created_at desc` | **필요** | `branch_uid` ASC, `created_at` DESC |
| `src/hooks/useShadowTracker.ts:42` | ProductionOrders | in | 없음 | `created_at desc` | **필요** | `branch_uid` ASC, `created_at` DESC |
| `src/hooks/useWarehouseTransactions.ts:61` | Inventory_Lists | in | `is_deleted == false` | 없음 | **필요** | `is_deleted` ASC, `branch_uid` ASC (기존과 동일) |
| `src/hooks/useWarehouseTransactions.ts:123` | Inventory_Transactions | in | 없음 | `created_at desc` | **필요** | `branch_uid` ASC, `created_at` DESC |
| `src/components/finance/ledger/useGeneralLedger.ts:59` | JournalEntries | in | `date >= start`, `date <= end` (선택) | `date asc` | **필요** | `branch_uid` ASC, `date` ASC |
| `src/hooks/useFinanceDashboard.ts:82` | clientReceivables | in | `dueDate >= startDay`, `dueDate <= endDay` | 없음 | **필요** | `branch_uid` ASC, `dueDate` ASC |
| `src/hooks/sales/useSalesDashboardData.ts:62` | SalesOrders | in | `created_at >= startOfMonthDate` | 없음 | **필요** | `branch_uid` ASC, `created_at` ASC |
| `src/hooks/production/fetchProductionData.ts:27` | ProductionOrders | in | `created_at >= startDate`, `created_at < endDate` | 없음 | **필요** | `branch_uid` ASC, `created_at` ASC |

---

## 5. 이전 보고서(BRE3·BRE4·BRE5·BRF1·BRF2) 인덱스 조각 판정표 (PLAN 4단계)

| 보고서 | 컬렉션 | 원본 인덱스 조각 필드 스펙 | 판정 | 근거 (2번 표 행 대조 및 사유) |
|---|---|---|---|---|
| **REPORT_BRE3** #1 | ProductionOrders | `status` ASC, `branch_uid` ASC | **채택** | `QcContent.tsx:47`, `stats/route.ts:150` 실제 쿼리와 일치 |
| **REPORT_BRE3** #2 | ProductionOrders | `branch_uid` ASC, `created_at` DESC | **채택** | `useShadowTracker.ts:42` 실제 쿼리와 일치 |
| **REPORT_BRE3** #3 | SalesOrders | `branch_uid` ASC, `created_at` ASC | **채택** | `useSalesDashboardData.ts:62`, `stats/route.ts:92` 실제 쿼리와 일치 |
| **REPORT_BRE3** #4 | clientReceivables | `branch_uid` ASC, `dueDate` ASC | **채택** | `useFinanceDashboard.ts:82` 실제 쿼리와 일치 |
| **REPORT_BRE3** #5 | Inventory_Lists | `is_deleted` ASC, `branch_uid` ASC | **채택** | `LimitWarningBanner.tsx:26`, `useWarehouseTransactions.ts:61` 등 실제 쿼리와 일치 |
| **REPORT_BRE4** #1 | SalesOrders | `branch_uid` ASC, `created_at` DESC | **채택** | `useSalesOrders.ts:33` 실제 쿼리와 일치 |
| **REPORT_BRE4** #2 | PurchaseOrders | `branch_uid` ASC, `created_at` DESC | **채택** | `usePurchaseOrders.ts:40` 실제 쿼리와 일치 |
| **REPORT_BRE4** #3 | Shipments | `branch_uid` ASC, `created_at` DESC | **채택** | `ShipmentsContent.tsx:33`, `shipments/route.ts:32` 실제 쿼리와 일치 |
| **REPORT_BRE4** #4 | Inventory_Lists | `is_deleted` ASC, `branch_uid` ASC | **기각 (중복)** | BRE3 #5 조각과 완전히 동일한 인덱스 |
| **REPORT_BRE4** #5 | Inventory_Transactions | `is_alarm` ASC, `branch_uid` ASC, `created_at` DESC | **채택** | `useAlarmCenter.ts:29`, `useSalesDashboardData.ts:111` 실제 쿼리와 일치 |
| **REPORT_BRE4** #6 | Collections | `branch_uid` ASC, `date` ASC | **채택** | `useSalesCatalogData.ts:23` 실제 쿼리와 일치 |
| **REPORT_BRE5** #1 | Inventory_Transactions | `branch_uid` ASC, `created_at` DESC | **채택** | `useWarehouseTransactions.ts:123` 실제 쿼리와 일치 |
| **REPORT_BRE5** #2 | ProductionOrders | `branch_uid` ASC, `created_at` ASC | **채택** | `fetchProductionData.ts:27` 실제 쿼리와 일치 |
| **REPORT_BRE5** #3 | JournalEntries | `branch_uid` ASC, `created_at` DESC | **채택** | `useJournalEntries.ts:46` 실제 쿼리와 일치 |
| **REPORT_BRE5** #4 | JournalEntries | `branch_uid` ASC, `date` ASC | **채택** | `useGeneralLedger.ts:59` 실제 쿼리와 일치 |
| **REPORT_BRF1** #1 | Inventory_Transactions | `item_id` ASC, `branch_uid` CONTAINS | **기각 (arrayConfig 오류) → 교정 채택** | `branch_uid`는 배열이 아니므로 `arrayConfig: CONTAINS` 오류. `item-history/route.ts:70` 실제 쿼리(`order: ASCENDING`)로 교정하여 채택 |
| **REPORT_BRF1** #2 | Shipments | `branch_uid` ASC, `created_at` DESC | **기각 (중복)** | BRE4 #3 조각과 완전히 동일한 인덱스 |
| **REPORT_BRF1** #3 | SalesReturns | `shipment_id` ASC, `branch_uid` ASC | **채택** | `sales/returns/route.ts:125` 실제 쿼리와 일치 |
| **REPORT_BRF1** #4 | Approvals | `status` ASC, `branch_uid` ASC | **채택** | `stats/route.ts:55` 실제 쿼리와 일치 |
| **REPORT_BRF1** #5 | ProductionOrders | `status` ASC, `branch_uid` ASC | **기각 (중복)** | BRE3 #1 조각과 완전히 동일한 인덱스 |
| **REPORT_BRF2** #1 | JournalEntries | `branch_uid` ASC, `date` DESC | **채택** | `journal-entries/route.ts:47` 실제 쿼리와 일치 |

- **총 조각 수**: 21개
- **채택**: 17개 고유 인덱스 + 1개 교정 채택 = **총 18개 신규 복합 인덱스**
- **기각**: 4개 (단순 중복 3개: BRE4 #4, BRF1 #2, BRF1 #5 / 원본 문법 오류 1개: BRF1 #1)

---

## 6. 추가한 인덱스 항목 수 및 전체 목록 (PLAN 5단계)

- **추가된 복합 인덱스 개수**: 18개
- **기존 복합 인덱스 개수**: 38개
- **병합 후 총 복합 인덱스 개수**: 56개 (`fieldOverrides` 3개 원형 유지)

### 추가된 18개 복합 인덱스 상세 스펙
1. **Approvals**: `status` (ASC), `branch_uid` (ASC)
2. **clientReceivables**: `branch_uid` (ASC), `dueDate` (ASC)
3. **Collections**: `branch_uid` (ASC), `date` (ASC)
4. **Inventory_Lists**: `is_deleted` (ASC), `branch_uid` (ASC)
5. **Inventory_Transactions**: `is_alarm` (ASC), `branch_uid` (ASC), `created_at` (DESC)
6. **Inventory_Transactions**: `branch_uid` (ASC), `created_at` (DESC)
7. **Inventory_Transactions**: `item_id` (ASC), `branch_uid` (ASC)
8. **JournalEntries**: `branch_uid` (ASC), `created_at` (DESC)
9. **JournalEntries**: `branch_uid` (ASC), `date` (ASC)
10. **JournalEntries**: `branch_uid` (ASC), `date` (DESC)
11. **ProductionOrders**: `status` (ASC), `branch_uid` (ASC)
12. **ProductionOrders**: `branch_uid` (ASC), `created_at` (ASC)
13. **ProductionOrders**: `branch_uid` (ASC), `created_at` (DESC)
14. **PurchaseOrders**: `branch_uid` (ASC), `created_at` (DESC)
15. **SalesOrders**: `branch_uid` (ASC), `created_at` (ASC)
16. **SalesOrders**: `branch_uid` (ASC), `created_at` (DESC)
17. **SalesReturns**: `shipment_id` (ASC), `branch_uid` (ASC)
18. **Shipments**: `branch_uid` (ASC), `created_at` (DESC)

---

## 7. 처리하지 못한 항목
- 없음 (100% 완료)

---

## 8. 작업 중 발견했으나 고치지 않은 것 (범위 밖이라)
1. `src/hooks/useInventoryAudit.ts:77` (`InventoryAuditDrafts`: `where("status", "==", "PENDING_CFO")`): 보고서 5종 조각 목록에 포함되어 있지 않아 계획서 제4조("추측으로 채택하지 마라")에 따라 임의로 추가하지 않음.
2. `src/app/api/companies/branches/handlers/branchActionHandlers.parts.ts:19` (`Users`: `where("company_code", "==", company_code).where("branch_uid", "==", target.uid)`): Firestore 단일 필드 자동 색인 병합(Index Merge)으로 복합 인덱스 없이 정상 실행되며 보고서 조각에 없어 제외.
3. `src/hooks/logistics/useLogisticsPipeline.ts:48, 61` 및 `MpsContent.tsx:34` (`status in [...]` + `branch_uid in [...]`): Firestore SDK 자체의 단일 쿼리 다중 in 제약 및 보고서 조각 부재로 제외.
