# REPORT BRE3 — 화면 목록 쿼리 지점 범위(대시보드·알림·AI·다운로드·모바일·생산화면)

## 1. 작업 번호별 대비 표

| 작업 번호 | 요구사항 | 구현 내용 | 결과 |
|---|---|---|---|
| **작업 1** | 대시보드 쿼리 지점 스코프 격리: `useCustomDashboardData.ts`의 `SalesOrders`, `PurchaseOrders`, `ProductionOrders` 쿼리 교체 | `getScopedDocs` 적용 (`{ limit: 20 }`, `{ limit: 10 }`). 200줄 초과 방지를 위해 보조 함수/인터페이스를 `useCustomDashboardData.parts.ts`로 추출 | 완료 (PASS) |
| **작업 2** | 모바일 대시보드 쿼리 지점 스코프 격리: `MobileDashboardContent.tsx`의 `ProductionOrders` 쿼리 교체 | `getScopedDocs(q, { limit: 10 })` 적용 | 완료 (PASS) |
| **작업 3** | AI 컨텍스트 쿼리 지점 스코프 격리: `domainContextFetchers.ts`의 `Approvals`, `operationsContextFetchers.ts`의 `Shipments`, `SalesOrders`, `ProductionOrders` 쿼리 교체 | `domainContextFetchers.ts`: `Approvals`에 `getScopedDocs` 적용<br>`operationsContextFetchers.ts`: `Shipments`, `SalesOrders`({ limit: 100 }), `ProductionOrders`에 `getScopedDocs` 적용 | 완료 (PASS) |
| **작업 4** | 엑셀 다운로드 지점 스코프 격리: `downloadFinance.ts`의 `JournalEntries`, `downloadOperations.ts`의 `SalesOrders`, `downloadProductionAndBom.ts`의 `ProductionOrders`, `BOM` 쿼리 교체 | `downloadFinance.ts`: `JournalEntries`에 `getScopedDocs` 적용({ limit: 100 })<br>`downloadOperations.ts`: `SalesOrders`에 `getScopedDocs` 적용({ limit: 100 })<br>`downloadProductionAndBom.ts`: `ProductionOrders`, `BOM`에 `getScopedDocs` 적용 | 완료 (PASS) |
| **작업 5** | SCM 대시보드 지점 스코프 격리: `ScmDashboardContent.tsx`의 `Shipments`, `InboundOrders`, `Returns`, `QualityClaims` 쿼리 교체 | 4개 격리 컬렉션 쿼리 모두 `getScopedDocs(..., { limit: 50 })`로 교체 | 완료 (PASS) |
| **작업 6** | 재무 대시보드 및 리밋 경고 배너 지점 스코프 격리: `useFinanceDashboard.ts`의 `clientReceivables`, `LimitWarningBanner.tsx`의 `Inventory_Lists` 실시간 구독 교체 | `useFinanceDashboard.ts`: `clientReceivables`에 `getScopedDocs` 적용<br>`LimitWarningBanner.tsx`: `Inventory_Lists`에 `subscribeScoped` 적용 | 완료 (PASS) |
| **작업 7** | 생산 화면 지점 스코프 격리: `useShadowTracker.ts`의 `ProductionOrders`, `QcContent.tsx`의 `ProductionOrders`, `MpsContent.tsx`의 `SalesOrders`, `Equipments`, `useEquipments.ts`의 `Equipments` 실시간 구독 교체 | `useShadowTracker.ts`: `subscribeScoped`({ orderBy: 'created_at', direction: 'desc' })<br>`QcContent.tsx`: `subscribeScoped` 적용 (parts 추출로 200줄 엄격 준수)<br>`MpsContent.tsx`: `SalesOrders`({ baseDisjunctions: 2, limit: 100 }) 및 `Equipments`에 `subscribeScoped` 적용 (parts 추출)<br>`useEquipments.ts`: `Equipments`에 `subscribeScoped` 적용 (parts 추출) | 완료 (PASS) |

## 2. 줄 수 전후 비교 (200줄 규칙 준수)

| 파일 경로 | 수정 전 줄 수 | 수정 후 줄 수 | 비고 |
|---|---|---|---|
| `src/components/dashboard/custom/useCustomDashboardData.ts` | 197 | 189 | parts 분리로 200줄 이하 준수 |
| `src/components/dashboard/custom/useCustomDashboardData.parts.ts` | - | 56 | 신규 parts (조건부 허용) |
| `src/app/[lang]/mobile/dashboard/components/MobileDashboardContent.tsx` | 147 | 148 | 200줄 이하 준수 |
| `src/hooks/ai-context/domainContextFetchers.ts` | 123 | 124 | 200줄 이하 준수 |
| `src/hooks/ai-context/operationsContextFetchers.ts` | 121 | 122 | 200줄 이하 준수 |
| `src/hooks/ai-search/downloadFinance.ts` | 130 | 131 | 200줄 이하 준수 |
| `src/hooks/ai-search/downloadOperations.ts` | 138 | 139 | 200줄 이하 준수 |
| `src/hooks/ai-search/downloadProductionAndBom.ts` | 110 | 111 | 200줄 이하 준수 |
| `src/app/[lang]/scm/components/ScmDashboardContent.tsx` | 97 | 98 | 200줄 이하 준수 |
| `src/hooks/useFinanceDashboard.ts` | 150 | 151 | 200줄 이하 준수 |
| `src/hooks/useShadowTracker.ts` | 108 | 109 | 200줄 이하 준수 |
| `src/components/LimitWarningBanner.tsx` | 82 | 83 | 200줄 이하 준수 |
| `src/app/[lang]/production/qc/components/QcContent.tsx` | 199 | 179 | parts 분리로 200줄 이하 준수 |
| `src/app/[lang]/production/qc/components/QcContent.parts.ts` | - | 28 | 신규 parts (조건부 허용) |
| `src/app/[lang]/production/mps/components/MpsContent.tsx` | 200 | 179 | parts 분리로 200줄 이하 준수 |
| `src/app/[lang]/production/mps/components/MpsContent.parts.tsx` | - | 73 | 신규 parts (조건부 허용) |
| `src/hooks/useEquipments.ts` | 190 | 110 | parts 분리로 200줄 이하 준수 |
| `src/hooks/useEquipments.parts.ts` | - | 96 | 신규 parts (조건부 허용) |
| `src/hooks/useShadowTracker.scope.test.ts` | - | 119 | 신규 테스트 (200줄 이하) |
| `src/hooks/useEquipments.scope.test.ts` | - | 115 | 신규 테스트 (200줄 이하) |
| `src/hooks/ai-context/domainContextFetchers.scope.test.ts` | - | 87 | 신규 테스트 (200줄 이하) |

## 3. 새 인덱스 JSON 조각

```json
[
  {
    "collectionGroup": "ProductionOrders",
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
      { "fieldPath": "branch_uid", "order": "ASCENDING" },
      { "fieldPath": "created_at", "order": "DESCENDING" }
    ]
  },
  {
    "collectionGroup": "SalesOrders",
    "queryScope": "COLLECTION",
    "fields": [
      { "fieldPath": "branch_uid", "order": "ASCENDING" },
      { "fieldPath": "created_at", "order": "ASCENDING" }
    ]
  },
  {
    "collectionGroup": "clientReceivables",
    "queryScope": "COLLECTION",
    "fields": [
      { "fieldPath": "branch_uid", "order": "ASCENDING" },
      { "fieldPath": "dueDate", "order": "ASCENDING" }
    ]
  },
  {
    "collectionGroup": "Inventory_Lists",
    "queryScope": "COLLECTION",
    "fields": [
      { "fieldPath": "is_deleted", "order": "ASCENDING" },
      { "fieldPath": "branch_uid", "order": "ASCENDING" }
    ]
  }
]
```

## 4. 테스트 이름 목록

### (1) `src/hooks/useShadowTracker.scope.test.ts`
- useShadowTracker off (ALL): onSnapshot 1회 원 쿼리 (지점 where 미추가)
- useShadowTracker on (['BR_1', '공통']): subscribeScoped 를 통해 branch_uid in where 절 추가

### (2) `src/hooks/useEquipments.scope.test.ts`
- useEquipments off (ALL): onSnapshot 1회 원 쿼리 (지점 where 미추가)
- useEquipments on (['BR_FACTORY_1']): subscribeScoped 를 통해 Equipments 에 branch_uid in 추가

### (3) `src/hooks/ai-context/domainContextFetchers.scope.test.ts`
- fetchApprovalsContext off (ALL): getDocs 1회 원 쿼리 (지점 where 미추가)
- fetchApprovalsContext on (['BR_HQ']): getScopedDocs 를 통해 Approvals 에 branch_uid in 추가

## 5. verify 끝 10줄

```
PASS view-inline guard: 0 violations found
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
Test Files  46 passed (46)
Tests  248 passed (248)
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
