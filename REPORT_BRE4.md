# REPORT_BRE4: 화면 목록 쿼리 지점 범위(영업·구매·물류)

## 1. 작업 대상별 대비 표

| 번호 | 대상 파일 | 주요 변경 내용 |
|---|---|---|
| 1 | `src/hooks/useSalesOrders.ts` | `SalesOrders` 쿼리에 `subscribeScoped` 적용 (orderBy: created_at desc, limit: 50). `loadMore` 커서 쿼리에 28개 초과 범위 경고 추가 및 `getScopedDocs` 적용. `fetchOrderItems` 로직 `useSalesOrders.parts.ts`로 분리하여 200줄 방어. |
| 2 | `src/hooks/usePurchaseOrders.ts` | `PurchaseOrders` 쿼리에 `subscribeScoped` 적용. `getClientBranchScope() !== 'ALL'` 일 때 기존 `branch_id` where 조건 우회, 스위치 off('ALL') 시 기존 로직 유지. `fetchPOItems`, `requestClosePO`, `requestMarkPOPaid`를 `usePurchaseOrders.parts.ts`로 분리. |
| 3 | `src/app/[lang]/orders/estimates/components/EstimatesContent.tsx` | `Estimates` 컬렉션 구독을 `onSnapshot`에서 `subscribeScoped`로 교체. 하위 Items 서브컬렉션 조회는 D-3 부모 판정 규칙에 따라 원형 보존. |
| 4 | `src/app/[lang]/orders/inbound/components/InboundContent.tsx` | `InboundOrders` 입고 검수 완료 로그 조회를 `subscribeScoped`로 교체. |
| 5 | `src/app/[lang]/orders/inbound/inspect/components/InboundInspectContent.tsx` | `PurchaseOrders` 승인 발주서 목록 조회를 `getScopedDocs`로 교체 (`baseDisjunctions: 2`). `Inventory_Lists` 창고 목록 조회도 `getScopedDocs`로 교체. |
| 6 | `src/app/[lang]/orders/shipments/components/ShipmentsContent.tsx` | `Shipments` 출하 목록 쿼리를 `subscribeScoped`로 교체 (`orderBy: created_at desc, limit: 200`). |
| 7 | `src/hooks/useShipmentCreator.ts` | `SalesOrders` 수주 대장 조회를 `getScopedDocs`로 교체 (`baseDisjunctions: 3, limit: 100`). `Inventory_Lists` 창고 조회를 `getScopedDocs`로 교체. |
| 8 | `src/hooks/logistics/useLogisticsPipeline.ts` | `SalesOrders` 및 `PurchaseOrders` 파이프라인 조회를 `subscribeScoped`로 교체 (`baseDisjunctions: statuses.length, limit: PIPELINE_LIMIT`). |
| 9 | `src/hooks/useReturnProcessor.ts` | `Returns` 반품 목록 실시간 구독을 `subscribeScoped`로 교체. |
| 10 | `src/hooks/useQualityClaims.ts` | `QualityClaims` 품질 클레임 실시간 구독을 `subscribeScoped`로 교체. |
| 11 | `src/components/sales/frames/SalesShipmentFrame.tsx` | `Inventory_Lists` 창고 조회를 `getScopedDocs`로 교체. `downloadEdi856` 헬퍼를 `SalesShipmentFrame.parts.ts`로 분리하여 200줄 방어. |
| 12 | `src/hooks/sales/useSalesDashboardData.ts` | `SalesOrders` 조회를 `getScopedDocs`로 교체 (`limit: 100`). `Inventory_Transactions` 알림 조회를 `subscribeScoped`로 교체 (`limit: 50`). 지점 격리 시 (`getClientBranchScope() !== 'ALL'`) `branch_id` 이름 필터 우회 적용. |
| 13 | `src/hooks/sales/useSalesCatalogData.ts` | `Collections` 조회를 `subscribeScoped`로 교체. `Inventory_Lists` 조회를 `getScopedDocs`로 교체. 지점 격리 시 (`getClientBranchScope() !== 'ALL'`) `viewableBranches` 사후 필터 우회 적용. |

## 2. 줄 수 전후 비교 (200줄 래칫 검증)

| 파일 경로 | 수정 전 | 수정 후 | 상태 |
|---|---|---|---|
| `src/hooks/useSalesOrders.ts` | 195 | 190 | PASS (200줄 미만) |
| `src/hooks/useSalesOrders.parts.ts` (신규) | - | 31 | PASS (200줄 미만) |
| `src/hooks/usePurchaseOrders.ts` | 197 | 165 | PASS (200줄 미만) |
| `src/hooks/usePurchaseOrders.parts.ts` (신규) | - | 90 | PASS (200줄 미만) |
| `src/app/[lang]/orders/estimates/components/EstimatesContent.tsx` | 164 | 165 | PASS (200줄 미만) |
| `src/app/[lang]/orders/inbound/components/InboundContent.tsx` | 194 | 195 | PASS (200줄 미만) |
| `src/app/[lang]/orders/inbound/inspect/components/InboundInspectContent.tsx` | 178 | 179 | PASS (200줄 미만) |
| `src/app/[lang]/orders/shipments/components/ShipmentsContent.tsx` | 86 | 88 | PASS (200줄 미만) |
| `src/hooks/useShipmentCreator.ts` | 172 | 173 | PASS (200줄 미만) |
| `src/hooks/logistics/useLogisticsPipeline.ts` | 90 | 91 | PASS (200줄 미만) |
| `src/hooks/useReturnProcessor.ts` | 127 | 128 | PASS (200줄 미만) |
| `src/hooks/useQualityClaims.ts` | 118 | 119 | PASS (200줄 미만) |
| `src/components/sales/frames/SalesShipmentFrame.tsx` | 197 | 189 | PASS (200줄 미만) |
| `src/components/sales/frames/SalesShipmentFrame.parts.ts` (신규) | - | 31 | PASS (200줄 미만) |
| `src/hooks/sales/useSalesDashboardData.ts` | 134 | 139 | PASS (200줄 미만) |
| `src/hooks/sales/useSalesCatalogData.ts` | 141 | 146 | PASS (200줄 미만) |
| `src/hooks/useOrdersBranchScope.test.ts` (신규) | - | 175 | PASS (200줄 미만) |

- **전체 200줄 초과 파일 개수**: 기준선 28개 -> 현재 28개 (0개 증가)

## 3. 새 복합 인덱스 후보 JSON 조각 (E7 취합용)

```json
[
  {
    "collectionGroup": "SalesOrders",
    "queryScope": "COLLECTION",
    "fields": [
      { "fieldPath": "branch_uid", "order": "ASCENDING" },
      { "fieldPath": "created_at", "order": "DESCENDING" }
    ]
  },
  {
    "collectionGroup": "PurchaseOrders",
    "queryScope": "COLLECTION",
    "fields": [
      { "fieldPath": "branch_uid", "order": "ASCENDING" },
      { "fieldPath": "created_at", "order": "DESCENDING" }
    ]
  },
  {
    "collectionGroup": "Shipments",
    "queryScope": "COLLECTION",
    "fields": [
      { "fieldPath": "branch_uid", "order": "ASCENDING" },
      { "fieldPath": "created_at", "order": "DESCENDING" }
    ]
  },
  {
    "collectionGroup": "Inventory_Lists",
    "queryScope": "COLLECTION",
    "fields": [
      { "fieldPath": "is_deleted", "order": "ASCENDING" },
      { "fieldPath": "branch_uid", "order": "ASCENDING" }
    ]
  },
  {
    "collectionGroup": "Inventory_Transactions",
    "queryScope": "COLLECTION",
    "fields": [
      { "fieldPath": "is_alarm", "order": "ASCENDING" },
      { "fieldPath": "branch_uid", "order": "ASCENDING" },
      { "fieldPath": "created_at", "order": "DESCENDING" }
    ]
  },
  {
    "collectionGroup": "Collections",
    "queryScope": "COLLECTION",
    "fields": [
      { "fieldPath": "branch_uid", "order": "ASCENDING" },
      { "fieldPath": "date", "order": "ASCENDING" }
    ]
  }
]
```

## 4. 테스트 목록

`src/hooks/useOrdersBranchScope.test.ts`
1. `useSalesOrders off (ALL): onSnapshot 1회 원 쿼리 (지점 where 미추가)`
2. `useSalesOrders on (['BR_1', '공통']): subscribeScoped 를 통해 branch_uid in where 절 추가`
3. `usePurchaseOrders off (ALL): 지점 사원인 경우 기존 where branch_id 조건 적용`
4. `usePurchaseOrders on (['BR_1']): 기존 branch_id 조건 우회하고 branch_uid in 절 추가`
5. `useSalesCatalogData on (['BR_1']): getScopedDocs 로 Inventory_Lists 조회 시 branch_uid in 절 추가`

## 5. Verify 실제 출력 (끝 10줄)

```
Test Files  27 passed (27)
     Tests  154 passed (154)
  Start at  11:52:22
  Duration  1.80s (transform 4.91s, setup 0ms, import 10.83s, tests 366ms, environment 4ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.

Exit Code: 0
```
