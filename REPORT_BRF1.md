# REPORT_BRF1: 서버 조회 API 지점 범위 (영업·물류·대시보드)

## 1. 작업 번호별 대비 표

| 번호 | 대상 모듈 / 라우트 | 변경 전 | 변경 후 (BRF1 적용) | 꺼진 회사 동작 변화 |
|---|---|---|---|---|
| 1 | `src/app/api/analytics/abc/route.ts` | SalesOrders 전체(최대 1000건) 가져와 모든 품목 Pareto ABC 집계 | `readBranchSwitch` + `branchScope` 조회 후 `scope !== 'ALL'`이면 메모리 집계 전 `filterByScope` 적용 | 0 (scope === 'ALL' 유지) |
| 2 | `src/app/api/analytics/bi/route.ts` | SalesOrders 전체(최대 500건) 순회하며 제품 마진 집계 | `readBranchSwitch` + `branchScope` 조회 후 `scope !== 'ALL'`이면 메모리 집계 전 `filterByScope` 적용 | 0 (scope === 'ALL' 유지) |
| 3 | `src/app/api/dashboard/stats/route.ts` | SalesOrders, Approvals, Inventory_Transactions, ProductionOrders count 쿼리 및 당월 수주 메모리 집계 | 격리 컬렉션 count 쿼리에 `scopeAdminQuery` 적용, 당월 수주 메모리 집계 루프 전 `filterByScope` 적용 | 0 (scope === 'ALL' 유지) |
| 4 | `src/app/api/inventory/item-history/route.ts` | Inventory_Transactions 품목 이력 전체 쿼리 | `readBranchSwitch` + `branchScope` 조회 후 `scope !== 'ALL'`이면 `scopeAdminQuery` 적용 | 0 (scope === 'ALL' 유지) |
| 5 | `src/app/api/hr/wbs-timesheet/route.ts` | Projects 전체 조회 후 반환 | `readBranchSwitch` + `branchScope` 조회 후 `scope !== 'ALL'`이면 `scopeAdminQuery` 적용 | 0 (scope === 'ALL' 유지) |
| 6 | `src/app/api/production/pm/route.ts` | Equipments 전체 조회 후 예방보전 평가 | `readBranchSwitch` + `branchScope` 조회 후 `scope !== 'ALL'`이면 `scopeAdminQuery` 적용 | 0 (scope === 'ALL' 유지) |
| 7 | `src/app/api/sales/receivables/route.ts` | clientReceivables 전체 조회 후 기존 `sameBranch` 필터로 걸러냄 | `readBranchSwitch` + `branchScope` 조회 후 `scopeAdminQuery` 적용, `scope !== 'ALL'`이면 기존 필터 건너뜀 | 0 (scope === 'ALL' 시 기존 필터 100% 동일) |
| 8 | `src/app/api/logistics/shipments/route.ts` | Shipments 전체 쿼리 및 기존 `where('branch_id', '==', branch)` 쿼리 분기 | `readBranchSwitch` + `branchScope` 조회 후 `scopeAdminQuery` 적용, `scope !== 'ALL'`이면 기존 필터 건너뜀 | 0 (scope === 'ALL' 시 기존 필터 100% 동일) |
| 9 | `src/app/api/sales/returns/route.ts` | SalesReturns 조회 후 타 지점 문서 발견 시 403 반환 | `readBranchSwitch` + `branchScope` 조회 후 `scopeAdminQuery` 적용, `scope !== 'ALL'`이면 기존 403 체크 건너뜀 | 0 (scope === 'ALL' 시 기존 403 체크 100% 동일) |
| 10 | `src/app/api/finance/initial-data/route.ts` | Accounts 및 Projects 전체 조회 | `readBranchSwitch` + `branchScope` 조회 후 Accounts 및 Projects 쿼리에 `scopeAdminQuery` 적용 | 0 (scope === 'ALL' 유지) |
| 11 | `src/lib/sales/salesAggregation.ts` | `NormalizedSalesOrder`에 `branch_uid` 부재 | `NormalizedSalesOrder` 인터페이스 및 `normalizeSalesOrder` 함수에 `branch_uid` 보존 필드 추가 | 0 (기존 필드 동작 100% 동일) |

## 2. 줄 수 전후 대조 (200줄 미만 검증)

| 파일 | 변경 전 줄 수 | 변경 후 줄 수 | 200줄 초과 여부 |
|---|---|---|---|
| `src/app/api/analytics/abc/route.ts` | 110 | 122 | 통과 (200줄 이하) |
| `src/app/api/analytics/bi/route.ts` | 158 | 165 | 통과 (200줄 이하) |
| `src/app/api/dashboard/stats/route.ts` | 176 | 187 | 통과 (200줄 이하) |
| `src/app/api/inventory/item-history/route.ts` | 123 | 129 | 통과 (200줄 이하) |
| `src/app/api/hr/wbs-timesheet/route.ts` | 130 | 136 | 통과 (200줄 이하) |
| `src/app/api/production/pm/route.ts` | 181 | 187 | 통과 (200줄 이하) |
| `src/app/api/sales/receivables/route.ts` | 167 | 180 | 통과 (200줄 이하) |
| `src/app/api/logistics/shipments/route.ts` | 105 | 105 | 통과 (200줄 이하) |
| `src/app/api/sales/returns/route.ts` | 161 | 176 | 통과 (200줄 이하) |
| `src/app/api/finance/initial-data/route.ts` | 111 | 118 | 통과 (200줄 이하) |
| `src/lib/sales/salesAggregation.ts` | 43 | 49 | 통과 (200줄 이하) |

- **Line Guard 실측치**: 28개 (기준선 28개와 동일, 증가 0)

## 3. 새 인덱스 JSON 조각 (Firestore Composite Indexes)

지점 격리 스코프(`branch_uid in [...]`) 및 복합 정렬/필터 조건에 필요한 Firestore 복합 인덱스 규격:

```json
{
  "indexes": [
    {
      "collectionGroup": "Inventory_Transactions",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "item_id", "order": "ASCENDING" },
        { "fieldPath": "branch_uid", "arrayConfig": "CONTAINS" }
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
      "collectionGroup": "SalesReturns",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "shipment_id", "order": "ASCENDING" },
        { "fieldPath": "branch_uid", "order": "ASCENDING" }
      ]
    },
    {
      "collectionGroup": "Approvals",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "status", "order": "ASCENDING" },
        { "fieldPath": "branch_uid", "order": "ASCENDING" }
      ]
    },
    {
      "collectionGroup": "ProductionOrders",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "status", "order": "ASCENDING" },
        { "fieldPath": "branch_uid", "order": "ASCENDING" }
      ]
    }
  ]
}
```

## 4. 새 테스트 파일 및 테스트 케이스 목록

1. `src/app/api/analytics/abc/route.branch.test.ts` (4개 테스트 통과)
   - (a) off·지점 직원 -> 변경 전과 동일 (모든 픽스처 포함)
   - (b) on·B1 -> B1+공통, 필드 없음 제외 (fail-closed)
   - (c) on·이사·master -> 전부 포함
   - (d) Companies 읽기 1회 검증
2. `src/app/api/analytics/bi/route.branch.test.ts` (4개 테스트 통과)
   - (a) off·지점 직원 -> 변경 전과 동일 (모든 픽스처 포함)
   - (b) on·B1 -> B1+공통, 필드 없음 제외 (fail-closed)
   - (c) on·이사·master -> 전부 포함
   - (d) Companies 읽기 1회 검증
3. `src/app/api/dashboard/stats/route.branch.test.ts` (4개 테스트 통과)
   - (a) off·지점 직원 -> 변경 전과 동일 (모든 문서 집계)
   - (b) on·B1 -> B1+공통, 필드 없음 제외 (fail-closed)
   - (c) on·이사·master -> 전부 집계
   - (d) Companies 읽기 1회 검증
4. `src/app/api/inventory/item-history/route.branch.test.ts` (4개 테스트 통과)
   - (a) off·지점 직원 -> 변경 전과 동일 (모든 트랜잭션 포함)
   - (b) on·B1 -> B1+공통, 필드 없음 제외 (fail-closed)
   - (c) on·이사·master -> 전부 포함
   - (d) Companies 읽기 1회 검증
5. `src/app/api/hr/wbs-timesheet/route.branch.test.ts` (4개 테스트 통과)
   - (a) off·지점 직원 -> 변경 전과 동일 (모든 프로젝트 포함)
   - (b) on·B1 -> B1+공통, 필드 없음 제외 (fail-closed)
   - (c) on·이사·master -> 전부 포함
   - (d) Companies 읽기 1회 검증
6. `src/app/api/production/pm/route.branch.test.ts` (4개 테스트 통과)
   - (a) off·지점 직원 -> 변경 전과 동일 (모든 설비 포함)
   - (b) on·B1 -> B1+공통, 필드 없음 제외 (fail-closed)
   - (c) on·이사·master -> 전부 포함
   - (d) Companies 읽기 1회 검증
7. `src/app/api/sales/receivables/route.branch.test.ts` (4개 테스트 통과)
   - (a) off·지점 직원 -> 변경 전과 동일 (기존 이름 필터 결과 포함)
   - (b) on·B1 -> B1+공통, 필드 없음 제외 (fail-closed)
   - (c) on·이사·master -> 전부 포함
   - (d) Companies 읽기 1회 검증
8. `src/app/api/logistics/shipments/route.branch.test.ts` (4개 테스트 통과)
   - (a) off·지점 직원 -> 변경 전과 동일 (기존 이름 필터 결과 포함)
   - (b) on·B1 -> B1+공통, 필드 없음 제외 (fail-closed)
   - (c) on·이사·master -> 전부 포함
   - (d) Companies 읽기 1회 검증
9. `src/app/api/sales/returns/route.branch.test.ts` (4개 테스트 통과)
   - (a) off·지점 직원 -> 변경 전과 동일 (기존 이름 필터에 의해 타지점 감지 403)
   - (b) on·B1 -> B1+공통, 필드 없음 제외 (fail-closed)
   - (c) on·이사·master -> 전부 포함
   - (d) Companies 읽기 1회 검증
10. `src/app/api/finance/initial-data/route.branch.test.ts` (4개 테스트 통과)
    - (a) off·지점 직원 -> 변경 전과 동일 (모든 계정과목 및 프로젝트 포함)
    - (b) on·B1 -> B1+공통, 필드 없음 제외 (fail-closed)
    - (c) on·이사·master -> 전부 포함
    - (d) Companies 읽기 1회 검증

## 5. verify 실제 출력 (끝 10줄) 및 종료 코드

```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-brf1


 Test Files  235 passed (235)
      Tests  1492 passed (1492)
   Start at  11:06:17
   Duration  32.47s (transform 11.85s, setup 0ms, import 366.85s, tests 9.37s, environment 38ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
- **Exit Code**: 0
