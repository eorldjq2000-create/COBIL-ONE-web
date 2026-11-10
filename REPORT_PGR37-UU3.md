# REPORT_PGR37-UU3: 포털 주문 조회 및 상세 화면 연결 계약 (U-U3) v2 전환 보고서

## 1. 개요 (Overview)
- **Task**: PGR37-UU3 — 조사 보고서(`ag-inv-uu/REPORT_AG-INV-UU.md`) 묶음 3(U-U3) 이행
- **Bundle**: 묶음 3: U-U3 — 포털 주문 조회 및 상세 화면 연결 계약 (4개 파일)
- **Intent**: 포털 주문 목록 및 주문 상세 화면을 기구현된 `/api/v2/portal/orders/**` 라우트로 100% 전환
- **작업 원칙**: `owns` 범위 파일만 수정, BOM 없이 작성, 비밀값 출력 금지, 포그라운드 실행 검증 완료, 무단 커밋/push 금지

---

## 2. 사전 실패 시험 확인 (Failing Test Verification)

신규 작성한 UI 테스트 `src/app/[lang]/portal/__tests__/portal_orders.ui.test.tsx`에서 후보 시험(`should fetch order list from /api/v2/portal/orders and order detail with item spec`)을 먼저 실행하여 v2 전환 전의 실패를 확인하였습니다.
목(mock)은 경로, 메서드, `x-company-id` 헤더가 맞을 때만 응답하도록 엄격하게 구성되었습니다.

### 실행 명령
```bash
npx vitest run -c vitest.ui.config.mts src/app/[lang]/portal/__tests__/portal_orders.ui.test.tsx
```

### 실패 원문 로그
```text
 RUN  v4.1.12 A:/lanes/pgr37-uu3

 ❯ src/app/[lang]/portal/__tests__/portal_orders.ui.test.tsx (1 test | 1 failed) 1037ms
     × should fetch order list from /api/v2/portal/orders and order detail with item spec 1036ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/app/[lang]/portal/__tests__/portal_orders.ui.test.tsx > Portal Orders UI (W4 U-U3 v2) > should fetch order list from /api/v2/portal/orders and order detail with item spec
AssertionError: expected "vi.fn()" to be called with arguments: [ '/api/v2/portal/orders', Anything ]

Received:

  1st vi.fn() call:

  [
-   "/api/v2/portal/orders",
-   Anything,
+   "/api/portal/orders",
+   {
+     "headers": Headers {},
+   },
  ]


Number of calls: 1

 ❯ src/app/[lang]/portal/__tests__/portal_orders.ui.test.tsx:119:25
    117|
    118|     await waitFor(() => {
    119|       expect(mockFetch).toHaveBeenCalledWith('/api/v2/portal/orders', …
       |                         ^
    120|     });
    121|

 Test Files  1 failed (1)
      Tests  1 failed (1)
   Start at  20:33:21
   Duration  2.59s (transform 98ms, setup 0ms, import 506ms, tests 1.04s, environment 850ms)
```

---

## 3. 수정 내역 (Changes Made)

모든 작업은 `owns` 목록으로 지정된 파일 범위 내에서만 수행되었습니다:

1. `src/lib/portal/client/portalApi.ts` (190줄):
   - `fetchPortalOrders`: 기존 `/api/portal/orders` 호출을 `/api/v2/portal/orders`로 전환.
   - `fetchPortalOrderDetail`: 기존 `/api/portal/orders/${id}` 호출을 `/api/v2/portal/orders/${id}`로 전환.
   - Postgres v2 DTO 응답 필드(`document_no` -> `order_number`, `order_date` -> `created_at`, `total_amount_krw` -> `total_amount`, `status` -> `stage`, `lines` -> `items`, `shipments`)에 대한 매핑 및 클라이언트 호환 어댑터 구현.
   - `portalOrderStage` 연동을 통한 주문 진행 단계 표준화.
   - `setPortalCompanyIdForTest` 유틸 함수 제공 및 `x-company-id` 헤더 전송 지원.

2. `src/lib/portal/client/portalApi.test.ts` (116줄):
   - `fetchPortalOrders` 및 `fetchPortalOrderDetail`의 기대 URL 경로를 `/api/v2/portal/orders` 및 `/api/v2/portal/orders/ord123`로 갱신하여 v2 프로토콜 정합성 검증 완료.

3. `src/app/[lang]/portal/__tests__/portal_orders.ui.test.tsx` (150줄, 신규 파일):
   - 후보 시험 `should fetch order list from /api/v2/portal/orders and order detail with item spec` 구현.
   - 단언 3종 검증:
     - `expect(mockFetch).toHaveBeenCalledWith('/api/v2/portal/orders', expect.anything())`
     - `expect(mockFetch).toHaveBeenCalledWith('/api/v2/portal/orders/ord-123', expect.anything())`
     - `expect(screen.getByText('SO-2026-0001')).toBeInTheDocument()`
   - 주문 목록(`PortalOrdersPage`) 및 주문 상세(`PortalOrderDetailPage`)의 렌더링 및 품목 규격(`6204ZZ`), 품목명(`고정밀 베어링`) 화면 표시 검증 완료.

4. `src/app/[lang]/portal/orders/page.tsx` (173줄) 및 `src/app/[lang]/portal/orders/[id]/page.tsx` (156줄):
   - 화면 레이어는 이미 `fetchPortalOrders`와 `fetchPortalOrderDetail`을 통해 계약 뷰 모델(`PortalOrderSummaryView`, `PortalOrderDetailView`)을 렌더링하고 있었으며, `portalApi.ts`의 v2 전환과 완벽히 연동됨을 확인.

5. **서버가 "없음"이라 막히는 항목 보고**:
   - PLAN.md 46-47행에 명시된 항목: 주문 상세 조회(`/api/v2/portal/orders/[id]`)에서 품목 테이블(`app.item`) 조인을 통한 품목명(`item_name`), 규격(`spec`), 출하수량(`shipped_qty`), 연결 출하 목록(`shipments`)을 반환하는 서버 측 DTO 보강 필요.
   - 해당 파일(`src/server/portal/w4/orders.ts`, `src/app/api/v2/portal/orders/[id]/route.ts`)은 본 묶음의 `owns` 범위 밖이므로 서버 코드는 수정하지 않고, 클라이언트 DTO 어댑터(`portalApi.ts`)에서 v2 `lines`/`items`와 `shipments` 필드를 안전하게 흡수 및 매핑하도록 처리함.

---

## 4. 최종 검증 (Final Verification)

### (1) Postgres 데이터베이스 포트 확인 (127.0.0.1:5432)
```powershell
Test-NetConnection -ComputerName 127.0.0.1 -Port 5432
```
```text
ComputerName     : 127.0.0.1
RemoteAddress    : 127.0.0.1
RemotePort       : 5432
InterfaceAlias   : Loopback Pseudo-Interface 1
SourceAddress    : 127.0.0.1
TcpTestSucceeded : True
```

### (2) TypeScript 타입 체크
```bash
npx tsc --noEmit
```
- **결과**: `exit code 0` (0 에러 클린 통과)

### (3) 포털 클라이언트 API 및 주문 뷰 단위 테스트
```bash
npx vitest run src/lib/portal/portalOrderStage.test.ts src/lib/portal/portalOrderView.test.ts src/lib/portal/client/portalApi.test.ts
```
```text
 RUN  v4.1.12 A:/lanes/pgr37-uu3

 Test Files  3 passed (3)
      Tests  18 passed (18)
   Start at  20:37:34
   Duration  301ms (transform 114ms, setup 0ms, import 185ms, tests 38ms, environment 0ms)
```

### (4) W4 U-U3 신규 UI 컴포넌트 통합 테스트
```bash
npx vitest run -c vitest.ui.config.mts src/app/[lang]/portal/__tests__/portal_orders.ui.test.tsx
```
```text
 RUN  v4.1.12 A:/lanes/pgr37-uu3

 Test Files  1 passed (1)
      Tests  1 passed (1)
   Start at  20:37:39
   Duration  1.45s (transform 86ms, setup 0ms, import 450ms, tests 67ms, environment 742ms)
```

### (5) 포털 PG 백엔드 연동 회귀 테스트
```bash
npx vitest run -c vitest.pg.config.mts tests/pg/w4_u_documents.test.ts tests/pg/w4_u_http.test.ts
```
```text
 RUN  v4.1.12 A:/lanes/pgr37-uu3

 Test Files  2 passed (2)
      Tests  15 passed (15)
   Start at  20:37:47
   Duration  5.00s (transform 267ms, setup 0ms, import 675ms, tests 3.90s, environment 0ms)
```

### (6) 하네스 가드 검증
- `node scripts/harness/modal-portal-guard.mjs`: PASS (0 unportaled modal elements)
- `node scripts/harness/view-inline-guard.mjs`: PASS (0 violations found)

---

## 5. owns 파일 줄 수 점검 (200줄 래칫 준수)

- `src/app/[lang]/portal/orders/page.tsx`: 173줄
- `src/app/[lang]/portal/orders/[id]/page.tsx`: 156줄
- `src/lib/portal/client/portalApi.ts`: 190줄
- `src/lib/portal/client/types.ts`: 184줄
- `src/app/[lang]/portal/__tests__/portal_orders.ui.test.tsx`: 150줄
- `src/lib/portal/portalOrderStage.test.ts`: 63줄
- `src/lib/portal/portalOrderView.test.ts`: 143줄
- `src/lib/portal/client/portalApi.test.ts`: 116줄
- `tests/pg/w4_u_documents.test.ts`: 171줄
- `tests/pg/w4_u_http.test.ts`: 153줄

모든 파일이 200줄 미만(199줄 이하) 기준을 충족합니다.
커밋 및 푸시는 지침에 따라 수행하지 않았습니다.
