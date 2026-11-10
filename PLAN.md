---
intent: "PGR30-PU5 — 조사 보고서(ag-inv-pu/REPORT_AG-INV-PU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/[lang]/orders/purchase-orders/components/OrderRequestsPanel.tsx"
  - "src/app/[lang]/orders/purchase-orders/components/PriceContractsPanel.tsx"
  - "src/app/[lang]/orders/purchase-orders/components/priceContract.logic.ts"
  - "src/components/SCM/purchase/UnreceivedReportModal.tsx"
  - "src/hooks/purchaseOrders/useUnreceivedReport.ts"
  - "src/hooks/purchaseOrders/unreceivedReport.ts"
  - "src/components/SCM/table/PurchaseOrderTrackingModal.tsx"
  - "tests/e2e/w4/price_contracts_requests.spec.ts"
  - "tests/pg/w4_price_contracts_requests.test.ts"
  - "REPORT_PGR30-PU5.md"
owns_source: "클로드 확인(11-10) — 위 보고서의 묶음 절 owns 목록을 그대로 옮김(백틱 경로 추출). 통합 브랜치 da9e9ef3 기준."
verify: "npx tsc --noEmit && npx vitest run && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/line-guard.mjs"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 설계 문서는 읽지 마라.
**기능을 지우거나 항상 503 으로 바꾸거나 단언을 지우거나 느슨하게 하거나 시험 제한 시간을 늘려 통과시키는 것 금지(사장님 규칙). 가짜 fetch 가 요청 내용과 상관없이 성공을 주는 시험 금지 — 목은 경로·메서드·x-company-id 헤더가 맞을 때만 성공을 돌려준다. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 할 일 — 아래 절이 계약 본문이다(보고서에서 그대로 옮김)
1. 아래 "실패하는 시험 후보"를 먼저 쓰고 실패를 확인(원문을 REPORT 에).
2. 아래 목적대로 owns 안의 화면·훅·서버를 고쳐 시험을 통과시킨다. owns 밖 파일을 고쳐야 통과하는 경우 그 파일은 고치지 말고 REPORT 에 파일:줄과 이유.
3. 검증(포그라운드, Postgres 127.0.0.1:5432 확인 후): npx tsc --noEmit, npx vitest run, npx vitest run -c vitest.ui.config.mts, 서버 파일을 바꿨으면 npx vitest run -c vitest.pg.config.mts. 요약 줄 원문을 REPORT 최종 검증 절에.

### [P-U5] 단가 계약·발주요청 큐 및 보고서 연결 계약 (6개 파일)
- **intent**: 단가 마스터 등록/조회를 `/api/v2/r/price-lists`로 전환하고, 부족재고 발주 추천 큐를 연결
- **owns**:
  - `src/app/[lang]/orders/purchase-orders/components/OrderRequestsPanel.tsx`
  - `src/app/[lang]/orders/purchase-orders/components/PriceContractsPanel.tsx`
  - `src/app/[lang]/orders/purchase-orders/components/priceContract.logic.ts`
  - `src/components/SCM/purchase/UnreceivedReportModal.tsx`
  - `src/hooks/purchaseOrders/useUnreceivedReport.ts`
  - `src/hooks/purchaseOrders/unreceivedReport.ts`
  - `src/components/SCM/table/PurchaseOrderTrackingModal.tsx`
  - `tests/e2e/w4/price_contracts_requests.spec.ts` (신규 제안)
  - `tests/pg/w4_price_contracts_requests.test.ts` (신규 제안)
- **실패하는 시험 후보**:
  - 이름: `should fetch price-lists via v2 and convert shortage recommendation to requisition`
  - 단언:
    - `expect(contractsRes.status).toBe(200)` (GET `/api/v2/r/price-lists`)
    - `expect(convertRes.status).toBe(201)` (POST `/api/v2/purchasing/requisitions/from-shortage`)
    - `expect(trackingWarehousesRes.status).toBe(200)` (GET `/api/v2/r/warehouses`)
- **서버가 "없음"이라 막히는 항목**:
  - 단가 계약의 수량별 최저가 추천 DTO(`recommendation`)는 서버 엔드포인트 부재로 클라이언트 측 계산 함수로 우선 대응.
  - 미입고 집계 전용 v2 엔드포인트 부재로 클라이언트에서 `/api/v2/r/purchase-orders`와 `purchase-order-lines`를 조합하여 엑셀 산출.


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/orders/purchase-orders` | `src/components/SCM/table/PurchaseOrderTrackingModal.tsx` | **Firestore 직접** · `Companies/{company_code}/Lists` getDocs (`src/components/SCM/table/PurchaseOrderTrackingModal.tsx:31`) | 창고: `/api/v2/r/warehouses` (`src/app/api/v2/r/[resource]/route.ts:11`)<br>배송: `/api/v2/logistics/overview` (`src/app/api/v2/logistics/overview/route.ts:4`) | 창고 선택 후 `ParcelTrackingModal` 연결 (입고 처리 연계) | 레거시의존 |
  | `[lang]/orders/purchase-orders` | `src/components/SCM/purchase/UnreceivedReportModal.tsx` | 훅 호출 · `src/hooks/purchaseOrders/useUnreceivedReport.ts:30` | 대응 v2: **없음** (미입고 전용 집계 엔드포인트 부재; `/api/v2/r/purchase-orders` + `purchase-order-lines` 결합 필요) | 쓰기 없음 (엑셀 내보내기) | 레거시의존 |
  | `[lang]/orders/purchase-orders` | `src/app/[lang]/orders/purchase-orders/components/OrderRequestsPanel.tsx` | 옛 API · `GET /api/inventory/orders/requests?status=...` (`src/app/[lang]/orders/purchase-orders/components/OrderRequestsPanel.tsx:41`)<br>v2 훅 · `useClientsData` (`src/hooks/clients/useClientsData.ts:20`) | 발주요청 큐 자원: `/api/v2/r/purchase-recommendation-queues` (`src/app/api/v2/r/[resource]/route.ts:11`)<br>발주요청 조회 전용: **없음** | ① 요청 취소: 옛 `PATCH /api/inventory/orders/requests/${id}` (`cancel`) → 대응 v2: **없음**<br>② 발주서 전환: 옛 `PATCH ...` (`convert`) → 대응 v2: `POST /api/v2/purchasing/requisitions/from-shortage`<br>③ 요청 거절: 옛 `PATCH ...` (`reject`) → 대응 v2: **없음** | 부분 |
  | `[lang]/orders/purchase-orders` | `src/app/[lang]/orders/purchase-orders/components/PriceContractsPanel.tsx` | 옛 API · `GET /api/scm/price-master?item_id=...&quantity=...` (`src/app/[lang]/orders/purchase-orders/components/PriceContractsPanel.tsx:44`)<br>v2 훅 · `useClientsData` (`src/hooks/clients/useClientsData.ts:20`) | 범용: `/api/v2/r/price-lists` (`src/app/api/v2/r/[resource]/route.ts:11`), `/api/v2/r/price-rules`<br>최적 추천 DTO(`recommendation`): **없음** | 계약 등록: 옛 `POST /api/scm/price-master` (`:70`) → 대응 v2: `POST /api/v2/r/price-lists` (`src/app/api/v2/r/[resource]/route.ts:101`) | 부분 |
