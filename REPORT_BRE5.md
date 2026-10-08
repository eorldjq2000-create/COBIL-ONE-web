# REPORT_BRE5 — 화면 목록 쿼리 지점 범위(재고·창고·생산데이터·재무)

## 1. 작업 번호별 대비 표

| 번호 | 대상 파일 | 기존 구현 | 변경 내용 (꺼진 회사 동작 변화 0) |
|---|---|---|---|
| 1 | `src/hooks/useWarehouseTransactions.ts` | `onSnapshot(listsQuery)`, `onSnapshot(q)` | `subscribeScoped` 교체, `orderBy`/`limit` opts 전달, `getClientBranchScope() === 'ALL'` 시에만 이름/지점 사후 필터 적용 (D-5) |
| 2 | `src/hooks/useWarehouseDetail.ts` | 단건 `getDoc`, 하위 Folders `onSnapshot` | D-3 규격에 따라 단건 및 하위 컬렉션 읽기 원형 유지 (변경 없음) |
| 3 | `src/hooks/sidebar/useSidebarWarehouse.ts` | `onSnapshot(listsQuery)` | `subscribeScoped` 교체, `getClientBranchScope() === 'ALL'` 시에만 이름/지점 사후 필터 적용 (D-5) |
| 4 | `src/hooks/mydb-dashboard/useDashboardLists.ts` | `onSnapshot(listsQuery)` | `subscribeScoped` 교체, `getClientBranchScope() === 'ALL'` 시에만 이름/지점 사후 필터 적용 (D-5) |
| 5 | `src/hooks/masterItems/masterItemsFetcher.ts` | `getDocs(listsRef)` | `getScopedDocs(listsRef)` 로 교체 |
| 6 | `src/components/mobile/modals/MobileStockInOutModal.tsx` | `getDocs(q)` | `getScopedDocs(q)` 로 교체 |
| 7 | `src/app/[lang]/warehouse/shorts/components/useShortsItems.ts` | `getDocs(collection(...))` | `getScopedDocs(collection(...))` 로 교체 |
| 8 | `src/hooks/clients/useClientsData.ts` | `onSnapshot(listsQuery)` | `subscribeScoped` 교체, 거래처 접두어/창고 사후 필터는 `getClientBranchScope() === 'ALL'` 일 때만 동작 (D-5) |
| 9 | `src/hooks/branch-transfer/useBranchTransferSubscriptions.ts` | `onSnapshot(q)` | `subscribeScoped` 교체, `getClientBranchScope() === 'ALL'` 일 때만 지점 사후 필터 적용 (D-5) |
| 10 | `src/hooks/useInventoryAudit.ts` | `onSnapshot(q)` | `subscribeScoped(q)` 로 교체 (InventoryAuditDrafts 격리 쿼리) |
| 11 | `src/hooks/production/fetchProductionData.ts` | `getDocs` 4건 병렬 호출 | `getScopedDocs` 로 교체, 활성 생산주문(`status in [...]`)에 `baseDisjunctions: 2` 전달, 사후 창고/주문 필터는 `getClientBranchScope() === 'ALL'` 시에만 동작 (D-5) |
| 12 | `src/hooks/finance/useJournalEntries.ts` | `onSnapshot(q)`, 커서 `getDocs(nextQ)` | `subscribeScoped` 및 `getScopedDocs` 로 교체, scope > 28개 초과 시 콘솔 경고 및 첫 페이지 유지 (C2 커서 제한) |
| 13 | `src/components/finance/ledger/useGeneralLedger.ts` | `getDocs` 2건, 커서 `getDocs` | `getScopedDocs` 로 교체, scope > 28개 초과 시 콘솔 경고 및 첫 페이지 유지 (C2 커서 제한) |

## 2. 파일 줄 수 전후 (200줄 기준선 28 준수)

| 파일 | 변경 전 줄 수 | 변경 후 줄 수 | 증감 | 200줄 이하 여부 |
|---|---|---|---|---|
| `src/hooks/useWarehouseTransactions.ts` | 178 | 180 | +2 | 통과 |
| `src/hooks/useWarehouseDetail.ts` | 161 | 160 | -1 | 통과 |
| `src/hooks/sidebar/useSidebarWarehouse.ts` | 106 | 109 | +3 | 통과 |
| `src/hooks/mydb-dashboard/useDashboardLists.ts` | 79 | 81 | +2 | 통과 |
| `src/hooks/masterItems/masterItemsFetcher.ts` | 71 | 71 | 0 | 통과 |
| `src/components/mobile/modals/MobileStockInOutModal.tsx` | 161 | 161 | 0 | 통과 |
| `src/app/[lang]/warehouse/shorts/components/useShortsItems.ts` | 134 | 134 | 0 | 통과 |
| `src/hooks/clients/useClientsData.ts` | 135 | 139 | +4 | 통과 |
| `src/hooks/branch-transfer/useBranchTransferSubscriptions.ts` | 107 | 109 | +2 | 통과 |
| `src/hooks/useInventoryAudit.ts` | 174 | 174 | 0 | 통과 |
| `src/hooks/production/fetchProductionData.ts` | 94 | 98 | +4 | 통과 |
| `src/hooks/finance/useJournalEntries.ts` | 112 | 123 | +11 | 통과 |
| `src/components/finance/ledger/useGeneralLedger.ts` | 164 | 173 | +9 | 통과 |
| `src/hooks/sidebar/useSidebarWarehouse.scope.test.ts` (신규) | - | 158 | +158 | 통과 |
| `src/hooks/production/fetchProductionData.scope.test.ts` (신규) | - | 160 | +160 | 통과 |
| `src/hooks/finance/useJournalEntries.scope.test.ts` (신규) | - | 159 | +159 | 통과 |

## 3. 새 복합 인덱스 JSON 조각 (E7 취합용)

```json
[
  {
    "collectionGroup": "Inventory_Transactions",
    "queryScope": "COLLECTION",
    "fields": [
      { "fieldPath": "branch_uid", "order": "ASCENDING" },
      { "fieldPath": "created_at", "order": "DESCENDING" }
    ]
  },
  {
    "collectionGroup": "ProductionOrders",
    "queryScope": "COLLECTION",
    "fields": [
      { "fieldPath": "branch_uid", "order": "ASCENDING" },
      { "fieldPath": "created_at", "order": "ASCENDING" }
    ]
  },
  {
    "collectionGroup": "JournalEntries",
    "queryScope": "COLLECTION",
    "fields": [
      { "fieldPath": "branch_uid", "order": "ASCENDING" },
      { "fieldPath": "created_at", "order": "DESCENDING" }
    ]
  },
  {
    "collectionGroup": "JournalEntries",
    "queryScope": "COLLECTION",
    "fields": [
      { "fieldPath": "branch_uid", "order": "ASCENDING" },
      { "fieldPath": "date", "order": "ASCENDING" }
    ]
  }
]
```

## 4. 테스트 이름

1. `src/hooks/sidebar/useSidebarWarehouse.scope.test.ts`:
   - `useSidebarWarehouse off (ALL): onSnapshot 1회 원 쿼리 및 이름/지점 필터 유지`
   - `useSidebarWarehouse on (["B1", "공통"]): subscribeScoped 로 branch_uid in 절 추가 및 이름 필터 우회`
2. `src/hooks/production/fetchProductionData.scope.test.ts`:
   - `fetchProductionData off (ALL): 원 쿼리 및 사후 필터 적용`
   - `fetchProductionData on (["B1", "공통"]): getScopedDocs 로 branch_uid in 절 추가 및 이름 필터 우회`
3. `src/hooks/finance/useJournalEntries.scope.test.ts`:
   - `useJournalEntries off (ALL): onSnapshot 원 쿼리`
   - `useJournalEntries on (["B1", "공통"]): subscribeScoped 로 branch_uid in 절 추가`
   - `loadMore 커서 제한: 28개 초과 지점 스코프 시 콘솔 경고 및 쿼리 생략`

## 5. Verify 실제 실행 결과 끝 10줄

```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-bre5


 Test Files  43 passed (43)
      Tests  221 passed (221)
   Start at  15:52:12
   Duration  2.82s (transform 8.31s, setup 0ms, import 17.28s, tests 573ms, environment 7ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
(Exit code: 0)
