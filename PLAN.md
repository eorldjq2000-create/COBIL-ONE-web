---
intent: "PGR31-LU2 — 조사 보고서(ag-inv-lu/REPORT_AG-INV-LU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/[lang]/orders/shipments/page.tsx"
  - "src/app/[lang]/orders/shipments/components/ShipmentsContent.tsx"
  - "src/app/[lang]/orders/shipments/components/ShipmentsHeader.tsx"
  - "src/app/[lang]/orders/shipments/components/ShipmentsKpiCards.tsx"
  - "src/app/[lang]/orders/shipments/components/ShipmentsTable.tsx"
  - "src/app/[lang]/orders/shipments/components/ShipmentStatusBadge.tsx"
  - "src/app/[lang]/orders/shipments/components/shipmentRowActions.logic.test.ts"
  - "tests/e2e/w4/l_shipments_dashboard.spec.ts"
  - "REPORT_PGR31-LU2.md"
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

### 묶음 2: `L-U2` — 출하 대시보드 및 실시간 목록 Firestore 탈피
* **대상 화면**: `src/app/[lang]/orders/shipments/page.tsx`
* **소유 파일 (`owns`)**:
  - `src/app/[lang]/orders/shipments/page.tsx`
  - `src/app/[lang]/orders/shipments/components/ShipmentsContent.tsx`
  - `src/app/[lang]/orders/shipments/components/ShipmentsHeader.tsx`
  - `src/app/[lang]/orders/shipments/components/ShipmentsKpiCards.tsx`
  - `src/app/[lang]/orders/shipments/components/ShipmentsTable.tsx`
  - `src/app/[lang]/orders/shipments/components/ShipmentStatusBadge.tsx`
  - 시험 경로: `src/app/[lang]/orders/shipments/components/shipmentRowActions.logic.test.ts` (기존), `tests/e2e/w4/l_shipments_dashboard.spec.ts` (신설)
* **작업 내용**:
  1. `ShipmentsContent.tsx`에서 Firestore `subscribeScoped` 제거.
  2. `v2List('shipments', { limit: 200 })` + `useV2Realtime(cc, ['shipment'], refetch)` 체계로 전환.
  3. `ShipmentsKpiCards` 및 테이블 행 매핑 DTO를 v2 `app.shipment` 스키마(`document_no`, `carrier_id`, `tracking_no`, `status`)에 정합.
* **실패하는 시험 후보 (이름 및 단언)**:
  1. `ShipmentsContent 컴포넌트 마운트 시 Firestore 구독 함수가 호출되지 않고 v2List가 호출된다`:
     - 단언: `expect(subscribeScoped).not.toHaveBeenCalled()`, `expect(v2List).toHaveBeenCalledWith('shipments', expect.anything(), expect.anything())`
  2. `Supabase Realtime 신호 수신 시 출하 목록이 갱신되어 최신 송장 번호가 렌더링된다`:
     - 단언: `expect(screen.getByText('SHP-20261110-0001')).toBeInTheDocument()`
* **서버가 "없음"이라 막히는 항목**: **없음** (`R(shipments, readOnly: true)` 범용 조회 엔드포인트 완비).


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | **D.1-L 정리 대상 Firestore 참조 파일** | **51개** | 비route 13개 (`ShipmentsContent.tsx:4`, `useShipmentCreator.ts:4` 등) + C.1 38개 |
  | `orders/shipments` | `components/ShipmentsContent.tsx:28-45` | Firestore 직접 실시간 구독:<br>`Companies/{cc}/Shipments` (`orderBy("created_at", "desc")`) | `R(shipments, readOnly: true)`<br>`src/server/resources/domains/inventory_logistics_logistics.ts:76`<br>+ `useV2Realtime(cc, ['shipment'])` | 없음 (목록 구독) | 미전환 |
  | `orders/shipments` | `components/ShipmentsHeader.tsx:8` | 없음 (라우팅 버튼) | 해당 없음 | 없음 | 완료 |
  | `orders/shipments` | `components/ShipmentsKpiCards.tsx:16` | props 계산 (`kpiCounts`) | `GET /api/v2/logistics/overview`<br>`src/app/api/v2/logistics/overview/route.ts:5` | 없음 | 미전환 |
  | `orders/shipments` | `components/ShipmentsTable.tsx:63` | props 수신 렌더링 | 해당 없음 | 없음 | 미전환 |
  | `orders/shipments` | `components/ShipmentStatusBadge.tsx:1` | 순수 UI 뱃지 | 해당 없음 | 없음 | 완료 |
