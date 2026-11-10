---
intent: "PGR31-LU1 — 조사 보고서(ag-inv-lu/REPORT_AG-INV-LU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/[lang]/orders/shipments/new/page.tsx"
  - "src/app/[lang]/orders/shipments/new/components/ShipmentsNewContent.tsx"
  - "src/app/[lang]/orders/shipments/new/PickingListTable.tsx"
  - "src/hooks/useShipmentCreator.ts"
  - "src/hooks/shipmentInstructLines.ts"
  - "src/lib/logistics/regionClassifier.ts"
  - "tests/e2e/w4/l_shipment_new.spec.ts"
  - "REPORT_PGR31-LU1.md"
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

### 묶음 1: `L-U1` — 신규 출하 지시 및 스마트 피킹 가이드 화면 연결
* **대상 화면**: `src/app/[lang]/orders/shipments/new/page.tsx`
* **소유 파일 (`owns`)**:
  - `src/app/[lang]/orders/shipments/new/components/ShipmentsNewContent.tsx`
  - `src/app/[lang]/orders/shipments/new/PickingListTable.tsx`
  - `src/hooks/useShipmentCreator.ts`
  - `src/hooks/shipmentInstructLines.ts`
  - `src/lib/logistics/regionClassifier.ts`
  - 시험 경로: `tests/e2e/w4/l_shipment_new.spec.ts` (신설)
* **작업 내용**:
  1. `useShipmentCreator` 내부의 Firestore `SalesOrders`, `Inventory_Lists` 조회를 `v2List('sales-orders')`, `v2List('locations')`로 전면 교체.
  2. 피킹 미리보기를 `GET /api/v2/shipments/picking?sales_order_id=...&from_location_id=...`로 교체.
  3. 출하지시 생성을 `POST /api/v2/shipments` (`sales_order_id`, `from_location_id`, `lines`) 규격으로 전환.
* **실패하는 시험 후보 (이름 및 단언)**:
  1. `useShipmentCreator가 Firestore 대신 v2List를 호출하여 출하 대상 수주서와 창고를 조회한다`:
     - 단언: `expect(getScopedDocs).not.toHaveBeenCalled()`, `expect(v2List).toHaveBeenCalledWith('sales-orders', expect.anything(), expect.anything())`
  2. `출하 지시 등록 시 POST /api/v2/shipments로 멱등 키와 함께 요청하여 201 Created를 반환받는다`:
     - 단언: `expect(apiFetch).toHaveBeenCalledWith('/api/v2/shipments', expect.objectContaining({ method: 'POST', headers: expect.objectContaining({ 'Idempotency-Key': expect.any(String) }) }))`
* **서버가 "없음"이라 막히는 항목**: **없음** (서버 `POST /api/v2/shipments`, `GET /api/v2/shipments/picking` 모두 구현 및 테스트 완료 상태).


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | **D.1-L 정리 대상 Firestore 참조 파일** | **51개** | 비route 13개 (`ShipmentsContent.tsx:4`, `useShipmentCreator.ts:4` 등) + C.1 38개 |
  | `orders/shipments/new` | `components/ShipmentsNewContent.tsx:14` | 없음 (UI 조합) | 해당 없음 | 없음 | 미전환 |
  | `orders/shipments/new` | `hooks/useShipmentCreator.ts:59-64` | Firestore: `Companies/{cc}/SalesOrders`<br>(`status in ['WAITING_SHIPMENT', 'PARTIALLY_SHIPPED', 'APPROVED']`) | `R(sales-orders, readOnly: true)`<br>`src/server/resources/domains/sales_purchase_orders.ts` | 없음 (단순 조회) | 미전환 |
  | `orders/shipments/new` | `hooks/useShipmentCreator.ts:73-78` | Firestore: `Companies/{cc}/Inventory_Lists`<br>(`is_deleted == false`) | `R(locations, readOnly: false)`<br>`src/server/resources/domains/master1_org.ts` | 없음 (단순 조회) | 미전환 |
  | `orders/shipments/new` | `hooks/useShipmentCreator.ts:96` | v1 API: `GET /api/logistics/shipments/picking-preview` | `GET /api/v2/shipments/picking`<br>`src/app/api/v2/shipments/picking/route.ts:5` | 없음 (미리보기 조회) | 미전환 |
  | `orders/shipments/new` | `hooks/useShipmentCreator.ts:145` | v1 API: `POST /api/logistics/shipments/instruct`<br>(헤더: `Idempotency-Key`) | `POST /api/v2/shipments`<br>`src/app/api/v2/shipments/route.ts:5` | 출하지시/부분출하 생성<br>`POST /api/v2/shipments` | 미전환 |
  | `orders/shipments/new` | `PickingListTable.tsx:6` | 정적 로직 (`DEFAULT_BIN`) | 해당 없음 (순수 프레젠테이션) | 없음 | 완료 |
  | `orders/shipments/new` | `hooks/shipmentInstructLines.ts:1` | 순수 클라이언트 정렬/빌드 유틸 | 해당 없음 | 없음 | 완료 |
  | `orders/shipments/new` | `lib/logistics/regionClassifier.ts:8` | 순수 로컬 우편번호/권역 DB | 해당 없음 | 없음 | 완료 |
