---
intent: "PGR34-NU1 — 조사 보고서(ag-inv-nu/REPORT_AG-INV-NU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/[lang]/production/[[...slug]]/page.tsx"
  - "src/app/[lang]/production/components/ProductionClientWrapper.tsx"
  - "src/hooks/useProduction.ts"
  - "src/hooks/production/fetchProductionData.ts"
  - "src/hooks/production/orders/useProductionOrderActions.ts"
  - "src/components/production/orders/ProductionCompleteModal.tsx"
  - "src/components/production/__tests__/production_orders.ui.test.tsx"
  - "tests/pg/w4_production_orders.test.ts"
  - "src/app/api/v2/production/overview/route.ts"
  - "[id]/complete/route.ts"
  - "REPORT_PGR34-NU1.md"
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

### [N-U1] 생산지시 및 BOM 현황 화면 연결 계약 (6개 파일)
- **intent**: `[lang]/production/[[...slug]]` 화면의 훅과 프레임에서 Firestore 직접 조회를 전면 제거하고 `/api/v2/production/overview`, `/api/v2/r/production-orders`, `/api/v2/production/[id]/complete`로 100% 전환
- **owns**:
  - `src/app/[lang]/production/[[...slug]]/page.tsx`
  - `src/app/[lang]/production/components/ProductionClientWrapper.tsx`
  - `src/hooks/useProduction.ts`
  - `src/hooks/production/fetchProductionData.ts`
  - `src/hooks/production/orders/useProductionOrderActions.ts`
  - `src/components/production/orders/ProductionCompleteModal.tsx`
  - `src/components/production/__tests__/production_orders.ui.test.tsx` (신규 제안)
  - `tests/pg/w4_production_orders.test.ts` (신규 제안)
- **실패하는 시험 후보**:
  - 이름: `should load orders from /api/v2/production/overview and complete production order via v2`
  - 단언:
    - `expect(mockFetch).toHaveBeenCalledWith(expect.stringContaining('/api/v2/production/overview'), expect.anything())`
    - `expect(completeRes.status).toBe(200)` (`POST /api/v2/production/${orderId}/complete`)
    - `expect(completeRes.body.status).toBe('COMPLETED')`
- **서버가 "없음"이라 막히는 항목**:
  - 없음 (`src/app/api/v2/production/overview/route.ts` 및 `[id]/complete/route.ts` 이미 구현 완료).


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | **서버 "없음"으로 판정된 결손 기능** | **6건** | ① 설비 OEE 종합 효율 KPI basis 연동 부재 (`src/app/api/v2/production/equipment/route.ts:17`에서 503 unavailable 발생), ② 사급자재 출고(`subcontract-material-issues`) 및 외주처 보관재고·실시간 잔액 집계 엔드포인트 부재, ③ 원가 기준 설정(`cost_settings`: 표준임률·제조간접비 배부기준) 저장 v2 부재, ④ 제품별 표준원가 세부 구성(재료비/노무비/경비) 산출 및 원가 엑셀 내보내기 v2 부재, ⑤ 주차별 교대근무 스케줄(그리드) 저장 및 근태(Attendance) 자동 연동 원자 처리 엔드포인트 부재, ⑥ MRP 부족자재 기반 협력사별 구매발주서(PO) 일괄 자동 생성 엔드포인트 부재 |
  | `[lang]/production/[[...slug]]` | `src/app/[lang]/production/components/ProductionClientWrapper.tsx` | 훅 호출 · `useProduction` (`ProductionClientWrapper.tsx:21`), `FeatureFlagContext:12` | 권한/세션: `/api/v2/me`, 플래그: `/api/v2/me/flags` | 주소창 탭 전환 및 스냅 스크롤 | 부분 |
  | `[lang]/production/[[...slug]]` | `src/hooks/useProduction.ts` | 훅 통합 위임 (`useBomManagement:63`, `useProductionOrders:64`, `fetchProductionData:45`) | 개요: `/api/v2/production/overview` (`src/app/api/v2/production/overview/route.ts:8`) | ① BOM 창고 설정 변경: **준비 중 안내** (`:73`)<br>② BOM 등록: **준비 중 안내** (`:79`)<br>③ 생산지시 생성: **준비 중 안내** (`:85`) | 부분(준비중) |
  | `[lang]/production/[[...slug]]` | `src/hooks/production/fetchProductionData.ts` | **Firestore 직접** · `Companies/{cc}/Inventory_Lists` getScopedDocs (`fetchProductionData.ts:25`)<br>**Firestore 직접** · `Companies/{cc}/BOM` getScopedDocs (`:26`)<br>**Firestore 직접** · `Companies/{cc}/ProductionOrders` getScopedDocs (`:27, 28`) | 창고: `/api/v2/r/warehouses` (`src/app/api/v2/r/[resource]/route.ts:11`)<br>BOM: `/api/v2/r/boms` (`:11`)<br>생산지시: `/api/v2/r/production-orders` (`:11`)<br>통합개요: `/api/v2/production/overview` (`src/app/api/v2/production/overview/route.ts:8`) | 쓰기 없음 (조회 전용) | 레거시의존 |
  | `[lang]/production/[[...slug]]` | `src/hooks/production/useBomManagement.ts` | 옛 API · `POST /api/production/bom` (`useBomManagement.ts:49`) | BOM 자원: `/api/v2/r/boms`<br>BOM-라우팅 통합: `POST /api/v2/production/bom-routing` (`src/app/api/v2/production/bom-routing/route.ts:4`) | BOM 등록(`handleBomAdd`): 옛 `POST /api/production/bom` (`:49`) → 대응 v2: `POST /api/v2/production/bom-routing` | 레거시의존 |
  | `[lang]/production/[[...slug]]` | `src/hooks/production/orders/useProductionOrderActions.ts` | 옛 API · `POST /api/trade/production-orders` (`useProductionOrderActions.ts:39`)<br>옛 API · `PATCH /api/production/orders` (`:67, 138`)<br>옛 API · `POST /api/production/complete` (`:87`)<br>옛 API · `POST /api/production/return` (`:112`) | 범용: `/api/v2/r/production-orders`<br>생산완료: `POST /api/v2/production/[id]/complete` (`src/app/api/v2/production/[id]/complete/route.ts:4`)<br>자재출고/반납: `POST /api/v2/production/materials` (`src/app/api/v2/production/materials/route.ts:4`)<br>산출/실적: `POST /api/v2/production/outputs` (`src/app/api/v2/production/outputs/route.ts:4`) | ① 생산지시 등록: 옛 `POST /api/trade/production-orders` → `POST /api/v2/r/production-orders`<br>② 창고 이동: 옛 `PATCH /api/production/orders` → `PATCH /api/v2/r/production-orders/[id]`<br>③ 생산 완료: 옛 `POST /api/production/complete` → `POST /api/v2/production/[id]/complete`<br>④ 자재 반납: 옛 `POST /api/production/return` → `POST /api/v2/production/materials` (`action: RETURN`)<br>⑤ 생산 시작: 옛 `PATCH /api/production/orders` → `POST /api/v2/r/production-orders/[id]/transition` | 레거시의존 |
  | `[lang]/production/[[...slug]]` | `src/hooks/production/orders/useProductionExcel.ts` | 옛 API · `POST /api/production/orders` (`useProductionExcel.ts:45`) | 대량 업로드: `/api/v2/imports` (`src/app/api/v2/imports/route.ts:15`) 또는 반복 `POST /api/v2/r/production-orders` | 엑셀 대량 업로드(`handleProductionExcelUpload`): 옛 `POST /api/production/orders` → 대응 v2: `POST /api/v2/imports` | 레거시의존 |
  | `[lang]/production/[[...slug]]` | `src/components/production/frames/ProductionDashboardFrame.tsx` | Props 전달 (`boms`, `orders`, `snapshotData`)<br>날씨 API · `/api/external-apis/weather` (`:16`) | 생산 개요: `/api/v2/production/overview` (`src/app/api/v2/production/overview/route.ts:8`) | 쓰기 없음 | 부분 |
  | `[lang]/production/[[...slug]]` | `src/components/production/orders/ProductionCompleteModal.tsx` | Props 핸들러 호출 (`onConfirm(orderId, goodQty, defectQty)`) | 생산완료 전용: `POST /api/v2/production/[id]/complete` (`src/app/api/v2/production/[id]/complete/route.ts:4`) | 생산 완료 실행 | 레거시의존 |
  | `[lang]/production/[[...slug]]` | `src/components/production/orders/MaterialReturnModal.tsx` | Props 핸들러 호출 (`onConfirm(orderId, items)`) | 자재 출고/반납: `POST /api/v2/production/materials` (`src/app/api/v2/production/materials/route.ts:4`) | 자재 반납 실행 | 레거시의존 |
  | `[lang]/production/bom` | `src/app/[lang]/production/bom/components/BomPageClient.tsx` | 옛 API · `GET /api/production/ecos/versions` (`BomPageClient.tsx:49`)<br>옛 API · `GET /api/production/ecos` (`:50`)<br>옛 API · `GET /api/production/ecos/drawings` (`:51`)<br>옛 API · `POST /api/production/ecos/backfill` (`:69`) | ECO 자원: `GET /api/v2/r/engineering-change-orders` (`src/app/api/v2/r/[resource]/route.ts:11`)<br>BOM 개정부품: `GET /api/v2/r/bom-components` (**readOnly**)<br>도면 개정: `GET /api/v2/r/drawing-revisions` (**readOnly**)<br>ECO 처리: `POST /api/v2/production/eco` (`src/app/api/v2/production/eco/route.ts:4`) | 개정 백필(`handleBackfill`): 옛 `POST /api/production/ecos/backfill` → 대응 v2: `POST /api/v2/production/eco` (`action: backfill`) | 레거시의존 |
  | `[lang]/production/bom` | `src/components/production/ecos/EcoRequestModal.tsx` | 옛 API · `POST /api/production/ecos/preview/impact` (`EcoRequestModal.tsx:53`)<br>옛 API · `POST /api/production/ecos` (`:77`) | ECO 처리 전용: `POST /api/v2/production/eco` (`src/app/api/v2/production/eco/route.ts:4`)<br>BOM-라우팅: `POST /api/v2/production/bom-routing` | ① 영향 분석 미리보기: 옛 `POST .../preview/impact` → `POST /api/v2/production/eco` (`action: impact_preview`)<br>② ECO 등록: 옛 `POST /api/production/ecos` → `POST /api/v2/production/eco` (`action: create`) | 레거시의존 |
  | `[lang]/production/bom` | `src/components/production/ecos/EcoDetailModal.tsx` | 옛 API · `POST /api/production/ecos/[id]/approve` (`EcoDetailModal.tsx:29`)<br>옛 API · `POST /api/production/ecos/apply-effective` (`:53`) | ECO 처리 전용: `POST /api/v2/production/eco` (`src/app/api/v2/production/eco/route.ts:4`)<br>결재엔진: `/api/v2/engines/approval/act` | ① 결재/승인/반려: 옛 `POST .../approve` → `POST /api/v2/production/eco` (`action: approve` 또는 `reject`)<br>② 즉시 적용: 옛 `POST .../apply-effective` → `POST /api/v2/production/eco` (`action: apply`) | 레거시의존 |
  | `[lang]/production/bom` | `src/components/production/ecos/DrawingPreviewModal.tsx` | Props 전달 (`drawings`) | 도면 파일 다운로드: `/api/v2/files/[id]/download` (`src/app/api/v2/files/[id]/download/route.ts:34`) | 쓰기 없음 (도면 뷰어) | 부분 |
  | `[lang]/production/costing` | `src/components/costing/StandardCostTab.tsx` | v2 훅 · `useV2List('items')` (`StandardCostTab.tsx:18`) | 품목: `/api/v2/r/items` (`src/app/api/v2/r/[resource]/route.ts:11`)<br>표준원가 산출 전용: **없음** | 재계산 클릭 시 준비 중 안내 토스트 (`:25`) | 부분(준비중) |
  | `[lang]/production/costing` | `src/components/costing/MonthlyActualTab.tsx` | v2 훅 · `useV2List('items')` (`MonthlyActualTab.tsx:40`)<br>v2 엔드포인트 · `GET /api/v2/engines/costing?month=...` (`:55`)<br>v2 엔드포인트 · `GET /api/v2/engines/costing/[id]` (`:62`) | 원가엔진: `/api/v2/engines/costing`<br>원가상세: `/api/v2/engines/costing/[id]`<br>원가자원: `/api/v2/r/cost-runs` | ① 실제원가 계산 실행: `POST /api/v2/engines/costing/run` (`src/app/api/v2/engines/costing/run/route.ts:21`)<br>② 엑셀 내보내기: **준비 중 안내** (`:96`) | **완료 (v2 단독)** |
  | `[lang]/production/crp` | `src/components/production/crp/CrpContainer.tsx` | v2 훅 · `useV2List('crp-loads')` (`CrpContainer.tsx:31`)<br>v2 훅 · `useV2List('mrp-runs')` (`:32`) | CRP 부하: `/api/v2/r/crp-loads`<br>MRP 실행: `/api/v2/r/mrp-runs`<br>CRP 상세: `/api/v2/engines/crp/[id]` | 능력소요계획 계산 실행: `POST /api/v2/engines/crp/run` (`src/app/api/v2/engines/crp/run/route.ts:5`) | **완료 (v2 단독)** |
  | `[lang]/production/equipment` | `src/hooks/useEquipments.parts.ts` | 옛 API · `POST /api/production/flush-shots` (`useEquipments.parts.ts:50`) | 설비처리 전용: `POST /api/v2/production/equipment` (`src/app/api/v2/production/equipment/route.ts:5`) | 샷수 플러시(`flushShots`): 옛 `POST /api/production/flush-shots` → `POST /api/v2/production/equipment` (`action: flush_shots`) | 레거시의존 |
  | `[lang]/production/equipment` | `src/app/[lang]/production/equipment/components/OeeRecordPanel.tsx` | Props 전달 (`equipments`) | 대응 v2: **없음** (서버 `api/v2/production/equipment/route.ts:17`에서 `mode: kpi` 호출 시 503 `EQUIPMENT_KPI_BASIS_NOT_INTEGRATED` 반환) | 쓰기 없음 (준비 중 배너 렌더링, `:22`) | 부분(준비중) |
  | `[lang]/production/equipment` | `src/app/[lang]/production/equipment/components/MicroStopModal.tsx` | 옛 API · `POST /api/production/micro-stop` (`MicroStopModal.tsx:32`) | 정지이력: `/api/v2/r/downtime-events` (`src/app/api/v2/r/[resource]/route.ts:11`) | 미세 정지 등록: 옛 `POST /api/production/micro-stop` → `POST /api/v2/r/downtime-events` | 레거시의존 |
  | `[lang]/production/mps` | `src/app/[lang]/production/mps/components/MpsContent.tsx` | **Firestore 직접** · `Companies/{cc}/SalesOrders` onSnapshot (`MpsContent.tsx:33`)<br>**Firestore 직접** · `Companies/{cc}/Equipments` onSnapshot (`:44`)<br>옛 API · `POST /api/production/mps` (`:69`) | 수주: `/api/v2/r/sales-orders`<br>설비: `/api/v2/r/equipment`<br>MPS계획: `/api/v2/r/mps-plans`<br>MPS품목: `/api/v2/r/mps-items`<br>예측-MPS 전용: `POST /api/v2/production/forecast-mps` (`src/app/api/v2/production/forecast-mps/route.ts:4`) | MPS 확정 등록(`handleConfirmMps`): 옛 `POST /api/production/mps` (`action: CONFIRM_MPS`) → 대응 v2: `POST /api/v2/production/forecast-mps` (`action: confirm`) | 레거시의존 |
  | `[lang]/production/mrp` | `src/app/[lang]/production/mrp/components/MrpContent.tsx` | 옛 API · `POST /api/mrp/explode` (`MrpContent.tsx:64`)<br>옛 API · `POST /api/mrp/generate-po` (`:110`) | MRP 전개/실행: `POST /api/v2/engines/mrp/run` (`src/app/api/v2/engines/mrp/run/route.ts:11`)<br>발주 생성: 대응 v2 **없음** (부족자재 PO 일괄 자동 생성 엔드포인트 미구현) | ① MRP 전개 연산(`handleRunMRP`): 옛 `POST /api/mrp/explode` → `POST /api/v2/engines/mrp/run`<br>② 부족자재 PO 일괄 생성(`handleGeneratePurchaseOrders`): 옛 `POST /api/mrp/generate-po` → 대응 v2 **없음** (PO 직접 생성 브릿지 필요) | 레거시의존 |
  | `[lang]/production/mrp` | `src/app/[lang]/production/mrp/components/MrpCreateProductionOrderButton.tsx` | **Firestore 직접** · `Companies/{cc}/BOM/{bomId}` getDoc (`MrpCreateProductionOrderButton.tsx:76, 85`)<br>옛 API · `POST /api/trade/production-orders` (`:128`) | BOM: `/api/v2/r/boms`<br>생산지시: `/api/v2/r/production-orders`<br>권고적용: `POST /api/v2/production/recommendations` (`src/app/api/v2/production/recommendations/route.ts:4`) | 생산지시 등록(`handleCreateOrder`): 옛 `POST /api/trade/production-orders` → 대응 v2: `POST /api/v2/r/production-orders` | 레거시의존 |
  | `[lang]/production/mrp` | `src/app/[lang]/production/mrp/components/MrpRunsHistory.tsx` | 옛 API · `GET /api/mrp/runs` (`MrpRunsHistory.tsx:52`) | MRP 이력: `GET /api/v2/engines/mrp` (`src/app/api/v2/engines/mrp/route.ts:5`)<br>상세: `GET /api/v2/engines/mrp/[id]` (`src/app/api/v2/engines/mrp/[id]/route.ts:5`)<br>자원: `GET /api/v2/r/mrp-runs` | 실행 이력 선택 로드 | 레거시의존 |
  | `[lang]/production/routing` | `src/hooks/useProductionRouting.ts` | **Firestore 직접** · `Companies/{cc}/Production_Routings` onSnapshot (`useProductionRouting.ts:39`)<br>옛 API · `POST /api/production/routing` (`:85`) | 라우팅 자원: `/api/v2/r/routings`, `/api/v2/r/routing-operations`<br>BOM-라우팅 전용: `POST /api/v2/production/bom-routing` (`src/app/api/v2/production/bom-routing/route.ts:4`)<br>산출/실적: `POST /api/v2/production/outputs` | 공정 실적 등록(`recordWorkResult`): 옛 `POST /api/production/routing` → 대응 v2: `POST /api/v2/production/outputs` 또는 `POST /api/v2/production/bom-routing` | 레거시의존 |
