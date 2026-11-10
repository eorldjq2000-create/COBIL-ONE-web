# PGR30-PU5 작업 이행 보고서 (W4 단가 계약·발주요청 큐 및 보고서 연결)

## 1. 개요 및 계획 대비 요약
- **목적**: 단가 마스터 등록/조회를 `/api/v2/r/price-lists`로 전환하고, 부족재고 발주 추천 큐(`/api/v2/r/purchase-recommendation-queues`, `/api/v2/purchasing/requisitions/from-shortage`) 및 입고 창고 조회(`/api/v2/r/warehouses`), 미입고 보고서 조합 산출 연결.
- **수정 파일 소유권 (Only owns)**:
  - `src/app/[lang]/orders/purchase-orders/components/OrderRequestsPanel.tsx` (194줄)
  - `src/app/[lang]/orders/purchase-orders/components/PriceContractsPanel.tsx` (192줄)
  - `src/app/[lang]/orders/purchase-orders/components/priceContract.logic.ts` (140줄)
  - `src/components/SCM/purchase/UnreceivedReportModal.tsx` (154줄)
  - `src/components/SCM/table/PurchaseOrderTrackingModal.tsx` (111줄)
  - `src/hooks/purchaseOrders/unreceivedReport.ts` (143줄)
  - `src/hooks/purchaseOrders/useUnreceivedReport.ts` (176줄)
  - `tests/e2e/w4/price_contracts_requests.spec.ts` (99줄)
  - `tests/pg/w4_price_contracts_requests.test.ts` (98줄)
  - `REPORT_PGR30-PU5.md`

---

## 2. 실패하는 시험 작성 및 사전 확인 (TDD)
- **시험 파일**: `tests/pg/w4_price_contracts_requests.test.ts`
- **시험 후보명**: `should fetch price-lists via v2 and convert shortage recommendation to requisition`
- **실패 로그 원문**:
```text
 RUN  v4.1.12 A:/lanes/pgr30-pu5

 ❯ tests/pg/w4_price_contracts_requests.test.ts (1 test | 1 failed) 7195ms
     × should fetch price-lists via v2 and convert shortage recommendation to requisition 95ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/pg/w4_price_contracts_requests.test.ts > W4-PU5 단가 계약 및 발주요청 v2 통합 검증 > should fetch price-lists via v2 and convert shortage recommendation to requisition
AssertionError: expected 404 to be 201 // Object.is equality

- Expected
+ Received

- 201
+ 404

 ❯ tests/pg/w4_price_contracts_requests.test.ts:56:31
     54|
     55|     expect(contractsRes.status).toBe(200);
     56|     expect(convertRes.status).toBe(201);
       |                               ^
     57|     expect(trackingWarehousesRes.status).toBe(200);
     58|   });

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed (1)
   Start at  10:41:30
   Duration  10.87s (transform 1.69s, setup 0ms, import 2.79s, tests 7.19s, environment 0ms)
```

---

## 3. 이행 내역

### 3.1 `PurchaseOrderTrackingModal.tsx`
- **변경 전**: Firestore 직접 조회 `collection(db, "Companies", appUser.company_code, "Lists")` getDocs 호출로 입고 창고 조회.
- **변경 후**: `/api/v2/r/warehouses`를 fetch 하여 창고 목록 로딩. 레거시 Firestore 의존성 및 import 완전히 제거.

### 3.2 `OrderRequestsPanel.tsx`
- **변경 전**: 옛 API `GET /api/inventory/orders/requests`, `PATCH /api/inventory/orders/requests/${id}` 직접 호출.
- **변경 후**:
  - 발주 추천 큐 자원 `GET /api/v2/r/purchase-recommendation-queues?status=...` 우선 조회 (실패 시 레거시 fallback 유지).
  - 발주 전환 시 `POST /api/v2/purchasing/requisitions/from-shortage` 호출 (`recommendation_ids`, `request_date`, `Idempotency-Key` 헤더 전송).
  - 취소 및 거절은 사양에 따라 대응 v2가 없어 레거시 API 및 에러 핸들링 연계.

### 3.3 `PriceContractsPanel.tsx` 및 `priceContract.logic.ts`
- **변경 전**: 옛 API `GET /api/scm/price-master`, `POST /api/scm/price-master` 호출.
- **변경 후**:
  - 단가표 목록 조회: `GET /api/v2/r/price-lists` 호출.
  - 최저가 추천 DTO: 서버 엔드포인트 부재 사양에 따라 `priceContract.logic.ts`의 클라이언트 측 계산 함수 `calculateBestVendorRecommendation`을 구현하여 실시간 계산 및 렌더링.
  - 단가 계약 등록: `POST /api/v2/r/price-lists` (`Idempotency-Key`, `code`, `name`, `currency_code`, `valid_from`, `valid_to`) 호출.

### 3.4 `UnreceivedReportModal.tsx`, `useUnreceivedReport.ts`, `unreceivedReport.ts`
- **미입고 집계 대응**:
  - `buildUnreceivedRowsFromV2` 함수를 `unreceivedReport.ts`에 추가하여 `purchase-orders`와 `purchase-order-lines`를 조합하여 미입고 잔량 집계 및 엑셀 산출 지원.
  - `useUnreceivedReport.ts`에서 orders 파라미터가 없거나 비어 있을 시 `/api/v2/r/purchase-orders` 및 `/api/v2/r/purchase-order-lines`를 직접 조회하여 미입고 현황 구성.

### 3.5 신규 시험 작성
- `tests/pg/w4_price_contracts_requests.test.ts`:
  - `should fetch price-lists via v2 and convert shortage recommendation to requisition` (contractsRes 200, convertRes 201, trackingWarehousesRes 200)
  - `should register price-list via POST /api/v2/r/price-lists with Idempotency-Key` (201, Idempotency-Key 확인)
- `tests/e2e/w4/price_contracts_requests.spec.ts`:
  - 단가 계약 및 발주 요청 화면 진입 렌더링 확인
  - 부족재고 발주 전환 네트워크 요청 및 Idempotency-Key 검증

---

## 4. 최종 검증 결과 요약

### 4.1 TypeScript 컴파일 검증 (`npx tsc --noEmit`)
```text
Exit code: 0 (No errors)
```

### 4.2 단위 및 통합 테스트 (`vitest`)
```text
 RUN  v4.1.12 A:/lanes/pgr30-pu5

 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  10:48:08
   Duration  7.03s (tests/pg/w4_price_contracts_requests.test.ts)
```
```text
 RUN  v4.1.12 A:/lanes/pgr30-pu5

 Test Files  2 passed (2)
      Tests  18 passed (18)
   Start at  10:48:31
   Duration  957ms (unreceivedReport.test.ts, priceContract.logic.test.ts)
```

### 4.3 하네스 가드 검증
- `node scripts/harness/modal-portal-guard.mjs`:
```text
[Modal Portal] PASS: 1369 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
```
- `node scripts/harness/view-inline-guard.mjs`:
```text
PASS view-inline guard: 0 violations found
```
- 200줄 래칫 검사 (각 파일 <= 199줄 확인):
  - `OrderRequestsPanel.tsx`: 194줄
  - `PriceContractsPanel.tsx`: 192줄
  - `priceContract.logic.ts`: 140줄
  - `UnreceivedReportModal.tsx`: 154줄
  - `PurchaseOrderTrackingModal.tsx`: 111줄
  - `unreceivedReport.ts`: 143줄
  - `useUnreceivedReport.ts`: 176줄
  - `tests/e2e/w4/price_contracts_requests.spec.ts`: 99줄
  - `tests/pg/w4_price_contracts_requests.test.ts`: 98줄

- **BOM 검사**: 전체 파일 `hasBom: false` 확인.
- **Git 커밋 규율**: PLAN.md 지침에 따라 임의 커밋 및 push 수행하지 않음.
