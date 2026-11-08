---
intent: "W4 기반 I-U — 재고 마스터·입고 검수·LOT/시리얼·창고 이동·실사 승인·부족재고 화면을 통합 v2 재고 서버에 연결하고 불변식과 멱등성을 검증한다."
risk: medium
bundle: "마스터 품목부터 입고 검수, LOT/시리얼 수불, 창고 이동/조정, 실사 승인까지 동일한 재고 수불 트랜잭션과 잔액 상태를 공유하므로 한 화면 계약에서 직렬 연결한다."
owns:
  - "src/app/[lang]/orders/inbound/__tests__/inbound.ui.test.tsx"
  - "src/app/[lang]/orders/inbound/components/InboundContent.tsx"
  - "src/app/[lang]/orders/inbound/inspect/__tests__/inspection.ui.test.tsx"
  - "src/app/[lang]/orders/inbound/inspect/components/InboundInspectContent.tsx"
  - "src/app/[lang]/orders/inbound/inspect/components/InspectItemList.tsx"
  - "src/app/[lang]/orders/inbound/inspect/components/InspectOrderSelector.tsx"
  - "src/app/[lang]/orders/inbound/inspect/components/inspectScan.logic.test.ts"
  - "src/app/[lang]/orders/inbound/inspect/components/inspectScan.logic.ts"
  - "src/app/[lang]/orders/inbound/inspect/page.tsx"
  - "src/app/[lang]/orders/inbound/page.tsx"
  - "src/app/[lang]/orders/inventory-audit/__tests__/inventory-audit.ui.test.tsx"
  - "src/app/[lang]/orders/inventory-audit/components/InventoryAuditContent.tsx"
  - "src/app/[lang]/orders/inventory-audit/components/auditScan.logic.test.ts"
  - "src/app/[lang]/orders/inventory-audit/components/auditScan.logic.ts"
  - "src/app/[lang]/orders/inventory-audit/components/inventoryAuditHold.logic.test.ts"
  - "src/app/[lang]/orders/inventory-audit/components/inventoryAuditHold.logic.ts"
  - "src/app/[lang]/orders/inventory-audit/page.tsx"
  - "src/app/[lang]/warehouse/[[...slug]]/WarehouseClientWrapper.tsx"
  - "src/app/[lang]/warehouse/[[...slug]]/page.tsx"
  - "src/app/[lang]/warehouse/error.tsx"
  - "src/app/[lang]/warehouse/layout.tsx"
  - "src/app/[lang]/warehouse/lists/[id]/page.tsx"
  - "src/app/[lang]/warehouse/lists/master/components/MasterItemsContent.tsx"
  - "src/app/[lang]/warehouse/lists/master/page.tsx"
  - "src/app/[lang]/warehouse/loading.tsx"
  - "src/app/[lang]/warehouse/serials/page.tsx"
  - "src/app/[lang]/warehouse/shorts/__tests__/ShortsContent.ui.test.tsx"
  - "src/app/[lang]/warehouse/shorts/components/ShortsContent.tsx"
  - "src/app/[lang]/warehouse/shorts/components/shorts.leadTime.test.ts"
  - "src/app/[lang]/warehouse/shorts/components/shorts.logic.test.ts"
  - "src/app/[lang]/warehouse/shorts/components/shorts.logic.ts"
  - "src/app/[lang]/warehouse/shorts/components/types.ts"
  - "src/app/[lang]/warehouse/shorts/components/useCreateShortagePr.ts"
  - "src/app/[lang]/warehouse/shorts/components/useShortsItems.ts"
  - "src/app/[lang]/warehouse/shorts/page.tsx"
  - "src/app/[lang]/warehouse/transactions/page.tsx"
  - "src/components/inventory/serials/SerialDetailModal.tsx"
  - "src/components/inventory/serials/SerialFilters.tsx"
  - "src/components/inventory/serials/SerialLedgerContent.tsx"
  - "src/components/inventory/serials/SerialStatusBadge.tsx"
  - "src/components/inventory/serials/SerialTable.tsx"
  - "src/components/inventory/serials/__tests__/SerialLedgerContent.ui.test.tsx"
  - "src/components/inventory/serials/serialLedger.logic.test.ts"
  - "src/components/inventory/serials/serialLedger.logic.ts"
  - "src/components/inventory/serials/types.ts"
  - "src/components/warehouse/AbcXyzPanel.tsx"
  - "src/components/warehouse/BranchTransferContent.tsx"
  - "src/components/warehouse/MasterItemsPanel.tsx"
  - "src/components/warehouse/OfflineReviewModal.tsx"
  - "src/components/warehouse/OfflineWarningBanner.tsx"
  - "src/components/warehouse/StockBalancesPanel.tsx"
  - "src/components/warehouse/StockMovementsPanel.tsx"
  - "src/components/warehouse/TransactionRow.tsx"
  - "src/components/warehouse/TransactionsContent.tsx"
  - "src/components/warehouse/WarehouseCapacityCard.tsx"
  - "src/components/warehouse/WarehouseCapacityField.tsx"
  - "src/components/warehouse/WarehouseDashboardContent.tsx"
  - "src/components/warehouse/WarehouseDataState.tsx"
  - "src/components/warehouse/WarehouseDetailView.tsx"
  - "src/components/warehouse/__tests__/LocationManagerModal.ui.test.tsx"
  - "src/components/warehouse/__tests__/MasterItemsPanel.ui.test.tsx"
  - "src/components/warehouse/__tests__/StockPanels.ui.test.tsx"
  - "src/components/warehouse/__tests__/WarehouseDashboard.ui.test.tsx"
  - "src/components/warehouse/__tests__/masterItemsPicker.ui.test.tsx"
  - "src/components/warehouse/locations/LocationManagerModal.tsx"
  - "src/components/warehouse/locations/locationManager.logic.test.ts"
  - "src/components/warehouse/locations/locationManager.logic.ts"
  - "src/components/warehouse/locations/useLocations.ts"
  - "src/components/warehouse/transactions/TransactionDetailModal.tsx"
  - "src/components/warehouse/transactions/TransactionMobileCard.tsx"
  - "src/components/warehouse/transactions/TransactionsEmptyState.tsx"
  - "src/components/warehouse/transactions/TransactionsFilterBar.tsx"
  - "src/components/warehouse/transactions/TransactionsTableHeader.tsx"
  - "src/components/warehouse/transactions/TransactionsTableView.tsx"
  - "src/components/warehouse/transactions/filterTransactions.ts"
  - "src/components/warehouse/transactions/types.ts"
  - "src/components/warehouse/valuation/MovingAverageValuation.tsx"
  - "src/hooks/inventory/__tests__/v2Fixtures.ts"
  - "src/hooks/inventory/inventoryV2.schemas.ts"
  - "src/hooks/inventory/useInventoryImport.ts"
  - "src/hooks/inventory/useInventoryV2List.ts"
  - "src/hooks/inventory/useInventoryV2Scope.ts"
  - "src/hooks/inventory/useMovingAverageValuation.ts"
  - "src/hooks/inventory/useWarehouseItemLotFlags.ts"
  - "src/hooks/useInventoryAudit.ts"
  - "tests/e2e/w4/i.spec.ts"
  - "REPORT_W4_I-U.md"
owns_source: "2026-11-09 A:/lanes/pgr2int HEAD 3e31a2a604f3986b5db3083412b9eecf67a9a8e7. git -C A:/lanes/pgr2int ls-files 명령으로 추적 파일 목록을 확인하고 W4_BUNDLES.md 2절 및 B.2-I 절의 화면 파일과 전용 컴포넌트 훅을 추출하여 구성함."
verify: "npx.cmd tsc --noEmit -p . && npx.cmd vitest run --configLoader native -c vitest.ui.config.mts && npx.cmd playwright test tests/e2e/w4/i.spec.ts --project=chromium --workers=1 && node scripts/check_i18n.js && node scripts/harness/kst-guard.mjs && node scripts/harness/client-secret-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/firebase-ratchet.mjs && node scripts/harness/line-guard.mjs && node scripts/harness/audit-guard.mjs && npm.cmd run harness"
attempt: 2
prior_failure:
  - "1차가 화면 코드를 하나도 바꾸지 않고, 화면 클릭 대신 page.evaluate 로 fetch 를 직접 호출하고 page.route 로 /api/v2 응답을 꾸며 '5 passed' 를 만들었다 — 화면 연결을 증명하지 않는 가짜 완료."
open:
  - "실제 창고/품목/재고 데이터가 없는 환경에서는 E2E 및 클릭 관통 시험이 차단된다."
  - "바코드 스캔 하드웨어 연동 및 외부 엑셀 업로드는 파서 규격 및 모의 파일로 검증한다."
  - "부족재고 기반 구매요청 연계는 P 계약(구매)과 상태를 동기화해야 한다."
---

## 실행 규칙과 소유 경계
기준은 A:/lanes/pgr2int의 HEAD(3e31a2a604f3986b5db3083412b9eecf67a9a8e7)다.
포그라운드로만 실행하며 백그라운드로 띄우고 기다리지 않는다. 하위 에이전트 실행을 금지한다. 커밋·push 금지. BOM 없이 저장한다.
단언 삭제·완화·압축 금지. 기준선 완화 금지. 설계 문서를 읽지 말고 본 계약에 명시된 사실에 근거하여 구현한다.
문자열 개수나 코드 라인 수로 v2 연결을 판정하지 않는다. 실제 네트워크 요청과 PG 행 변화를 검증한다.
소유권(owns)은 재고 화면 폴더, 전용 컴포넌트, 전용 훅, E2E 테스트, 보고서로 한정한다.
서버 라우트, DB 마이그레이션, 다국어 사전(locales), 자원 레지스트리, 공용 컴포넌트는 소유를 금지하며 수정이 필요한 경우 C(코어)에 제출 절로 인계한다.
시작 및 종료 시 git status --short 및 git diff --name-only를 대조하여 소유권 밖 파일 수정이 없음을 확인한다.

## 이미 있는 사실과 동결 인터페이스
통합 브랜치 A:/lanes/pgr2int에 I-S 서버가 병합되어 아래 엔드포인트가 실제 운영 가능하다:
- POST /api/v2/stock-receipts: 발주 기반 매입 입고 검수 및 일반 입고 수불 등록 (src/app/api/v2/stock-receipts/route.ts). purchase_order_id, lines 배열(item_id, location_id, received_quantity, accepted_quantity, rejected_quantity, lot_no, serial_numbers)을 입력받아 201 응답과 receipt 객체를 반환한다.
- POST /api/v2/inventory/movements: 창고간 이동 및 수량 조정 전용 엔드포인트 (src/app/api/v2/inventory/movements/route.ts). item_id, from_location_id, to_location_id, quantity, movement_type(TRANSFER/ADJUSTMENT), notes를 입력받아 201 응답을 반환한다.
- POST /api/v2/inventory/counts/[id]/lines: 실사 행 저장 DRAFT (src/app/api/v2/inventory/counts/[id]/lines/route.ts). count_id에 품목 실사 수량을 저장한다.
- POST /api/v2/inventory/counts/[id]/submit: 실사 상신 SUBMITTED (src/app/api/v2/inventory/counts/[id]/submit/route.ts).
- POST /api/v2/inventory/counts/[id]/post: 실사 CFO 2차 승인 및 조정 수불 확정 POSTED (src/app/api/v2/inventory/counts/[id]/post/route.ts). 기안자 자기승인 방어가 내장되어 있다.
- POST /api/v2/inventory/master-actions: 품목/거래처 마스터 제어 (src/app/api/v2/inventory/master-actions/route.ts). 품목 비활성화 방어 및 UOM 검증을 수행한다.
- GET /api/v2/inventory/summary: 창고별 재고 요약, 안전재고 미달 부족재고, 시리얼 원장 뷰 반환 (src/app/api/v2/inventory/summary/route.ts).
- POST /api/v2/engines/valuation/run: 이동평균법 재고평가 엔진 실행 (src/app/api/v2/engines/valuation/run/route.ts).
- 범용 자원 라우트: GET /api/v2/r/warehouses, items, uoms, item-barcodes, inventory-lots, inventory-serials, stock-locations, stock-balances, stock-movements, goods-receipts, inventory-counts, purchase-recommendation-queues.

## 할 일 1번 — 실패하는 시험 먼저
1. tests/e2e/w4/i.spec.ts 작성: 실제 브라우저 셸 로그인 상태에서 재고 화면 전체를 관통하는 시나리오를 구성하고 실패를 먼저 관측한다:
   - 입고 검수: 발주 선택 -> 품목별 입고수량/합격수량 입력 -> LOT 번호 및 시리얼 입력 -> 확정 버튼 클릭 시 POST /api/v2/stock-receipts 요청 및 Idempotency-Key 관측.
   - 불량/반려 처리: 합격 수량 미달 및 반려 사유 입력 시 원자적 분리 처리 확인.
   - 수불 및 잔액 갱신: 입고 직후 창고별 재고 현황(StockBalancesPanel) 및 수불 원장(TransactionsContent)에서 증가된 수량 즉시 반영 관측.
   - 창고 이동: LocationManagerModal / BranchTransferContent에서 출발/도착 위치 지정 및 이동 실행 시 POST /api/v2/inventory/movements 관측.
   - 재고 실사: 실사 전표 생성 -> 행별 실사 수량 입력(lines) -> 상신(submit) -> 승인(post) 단계별 상태 전이 관측.
   - 부족재고(Shorts): 안전재고 미달 품목 조회(GET /api/v2/inventory/summary) -> 구매요청(PR) 버튼 클릭 시 품목/수량 보존 확인.
2. 단위/컴포넌트 시험 검증:
   - src/app/[lang]/orders/inbound/__tests__/inbound.ui.test.tsx: 옛 v1 API 호출 제거 및 v2 클라이언트 연결 실패를 먼저 확인.
   - src/app/[lang]/orders/inbound/inspect/__tests__/inspection.ui.test.tsx: 다중 행 LOT/시리얼 입력 검증 실패 확인.
   - src/app/[lang]/orders/inventory-audit/__tests__/inventory-audit.ui.test.tsx: 실사 상신/승인 분리 실패 확인.
   - src/app/[lang]/warehouse/shorts/__tests__/ShortsContent.ui.test.tsx: v2 부족재고 요약 API 연동 실패 확인.
3. 시험 실행 명령: npx.cmd vitest run --configLoader native -c vitest.ui.config.mts src/app/[lang]/orders/inbound src/app/[lang]/orders/inventory-audit src/app/[lang]/warehouse

## 할 일 2번 — 화면별 v2 서버 연결 명세
1. 매입 입고 및 검수 화면 ([lang]/orders/inbound, [lang]/orders/inbound/inspect):
   - InboundContent 및 InboundInspectContent에서 기존 v1/직접 fetch 경로를 제거하고 v2Fetch 또는 useInventoryV2List로 교체한다.
   - InspectItemList에서 행별 합격/불합격 수량과 LOT 번호 입력을 필수 검증한다.
   - 확정 요청 시 POST /api/v2/stock-receipts에 Idempotency-Key 헤더를 포함하여 전송한다.
   - 두 번째 행 LOT 누락 등 검증 실패 시 전체 작업이 취소되고 사용자에게 필드별 오류를 명확히 표시한다.
2. 재고 실사 화면 ([lang]/orders/inventory-audit):
   - InventoryAuditContent에서 inventory-counts 자원 조회 및 lines/submit/post 3단계 전이를 연결한다.
   - auditScan.logic.ts를 v2 품목 바코드 조회와 연결하여 스캔 시 실사 수량이 자동 누적되도록 한다.
   - CFO 승인 권한이 없는 계정에서는 '승인' 버튼이 비활성화되며, 기안자 본인의 전표는 자체 승인할 수 없음을 안내한다.
3. 창고 대시보드 및 상세 목록 ([lang]/warehouse/[[...slug]], [lang]/warehouse/lists/[id], [lang]/warehouse/lists/master):
   - WarehouseDashboardContent, StockBalancesPanel, StockMovementsPanel에서 GET /api/v2/r/stock-balances, GET /api/v2/r/stock-movements, GET /api/v2/inventory/summary를 연결한다.
   - 창고 위치 관리(LocationManagerModal)에서 위치 생성/수정/삭제를 GET/POST /api/v2/r/stock-locations와 연결한다.
   - MasterItemsPanel 및 MasterItemsContent에서 품목 비활성화 시 POST /api/v2/inventory/master-actions를 호출하고 재고 잔액 존재 시 비활성화 방어 메시지를 띄운다.
4. 시리얼 관리 화면 ([lang]/warehouse/serials):
   - SerialLedgerContent 및 SerialTable에서 GET /api/v2/r/inventory-serials 및 summary 조회를 연결한다.
   - 시리얼 상태(IN_STOCK, SHIPPED, DISPOSED) 필터링 및 위치 이력 팝업을 연동한다.
5. 부족재고 화면 ([lang]/warehouse/shorts):
   - ShortsContent에서 GET /api/v2/inventory/summary의 부족재고 뷰(safety_stock 미달 품목)를 직접 소비한다.
   - useCreateShortagePr에서 선택한 부족 품목과 권고 수량을 구매요청(P 계약 연계) 페이로드로 안전하게 변환한다.
6. 재고 이동 및 수불 트랜잭션 ([lang]/warehouse/transactions):
   - TransactionsContent에서 수불 원장 목록과 필터를 연결하고, 오프라인 큐가 발생할 경우 동일한 작업 키를 유지하여 재전송 시 중복 수불 생성을 방지한다.

## 할 일 3번 — 컴포넌트·훅·상태 관리 및 멱등성
1. 전용 훅 갱신 (src/hooks/inventory/):
   - useInventoryV2List.ts: SWR/React Query 기반 캐싱을 적용하되 창고/지점 변경 시 캐시를 즉시 무효화한다.
   - useInventoryV2Scope.ts: currentCompanyId 및 currentViewBranchId를 요청 헤더(x-company-id, x-branch-id)에 누락 없이 주입한다.
   - useMovingAverageValuation.ts: POST /api/v2/engines/valuation/run 호출 및 결과 조회를 단일 비행(single-flight)으로 제어한다.
2. 멱등성(Idempotency) 보장:
   - 입고 확정, 이동 실행, 실사 승인 등 상태 변경 버튼 클릭 시 crypto.randomUUID()로 생성된 Idempotency-Key를 전송한다.
   - 더블 클릭이나 네트워크 재전송 시 동일한 키를 전송하여 중복 수불(POSTED)이 0건임을 보장한다.
   - 네트워크 오류 후 재시도 시에도 작성 중인 폼 데이터와 키를 유지한다.
3. Firebase 및 구형 DTO 완전 제거:
   - owns 목록 내 모든 파일에서 firebase, firestore, getDoc, setDoc, collection, doc import를 완전히 제거한다.
   - v1 API 경로(/api/inventory/..., /api/warehouse/...) 호출부를 전면 제거하고 /api/v2/ 엔드포인트로 대체한다.
   - Firestore FeatureFlags 의존성을 제거하고 v2 me/flags 또는 정적 설정으로 전환한다.

## 보안과 인계 (C 제출 절)
1. 보안 수칙:
   - 화면단에서 서비스 역할 키, 데이터베이스 직접 연결, 관리자 전용 권한을 우회하는 코드를 절대 작성하지 않는다.
   - URL 파라미터, 로컬 스토리지, 콘솔 로그에 시리얼 번호 외 민감 식별자나 내부 DB 에러 전문을 노출하지 않는다.
   - 모든 사용자 입력은 클라이언트 Zod 스키마로 사전 검증하고 서버 strict Zod 에러를 정제하여 표시한다.
2. C(코어) 제출 절 (공용 자원 변경 필요 시):
   - 신규 다국어 번역 키가 필요한 경우: src/locales/{ko,en,ja,zh}.json에 직접 커밋하지 않고 REPORT_W4_I-U.md의 'C 다국어 제출 목록'에 정적 키와 언어별 번역을 명시하여 C 레인에 인계한다.
   - 공용 컴포넌트(src/components/common/, layout, navigation) 수정이 필요한 경우: 해당 파일 수정을 금지하고 제안 변경 내역을 C에 제출한다.
   - DB 스키마/마이그레이션 변경 요구: 수불 트리거 보강이나 인덱스 추가 필요 시 C 마이그레이션 담당자에게 인계한다.

## 완료 판정 명령
1. 포그라운드 실행 순서:
   - 1단계: npx.cmd vitest run --configLoader native -c vitest.ui.config.mts src/app/[lang]/orders/inbound src/app/[lang]/orders/inventory-audit src/app/[lang]/warehouse src/components/inventory/serials src/components/warehouse src/hooks/inventory
   - 2단계: npx.cmd tsc --noEmit -p .
   - 3단계: npx.cmd playwright test tests/e2e/w4/i.spec.ts --project=chromium --workers=1
   - 4단계: node scripts/check_i18n.js
   - 5단계: node scripts/harness/client-secret-guard.mjs
   - 6단계: node scripts/harness/firebase-ratchet.mjs (기존 수치 대비 owns 내 제거 확인)
   - 7단계: node scripts/harness/line-guard.mjs (200줄 초과 파일 0개)
   - 8단계: node scripts/harness/kst-guard.mjs 및 audit-guard.mjs
2. REPORT_W4_I-U.md 작성 항목:
   - 실패 시험 먼저 재현 로그 원문 (TDD 증적)
   - 수정/생성된 owns 파일 전수 목록 및 줄 수
   - 각 게이트별 실제 포그라운드 실행 명령어와 exit code
   - Playwright E2E 네트워크 탭 관측 증거 (실제 v2 경로, HTTP 메서드, Idempotency-Key 관측 로그)
   - Firebase import 제거량 및 래칫 수치
   - C 레인 제출 항목 목록 (번역키, 공용 인계 사항)

## 2차 (attempt 2) — 이 절만 하면 된다. 1차 결과는 무효다
설계 문서는 읽지 마라.
**금지:** Playwright 에서 `page.route`·`route.fulfill`·모의 응답으로 /api/v2 를 꾸미는 것, `page.evaluate` 로 fetch 를 직접 부르는 것, 화면 코드를 안 바꾸고 시험만 만드는 것. 이런 시험은 연결 증거가 아니다.
1. 재고 묶음 화면(owns 의 src/app/[lang] 재고·입고·실사·창고 폴더)의 데이터 호출을 **실제로** 바꾼다: 옛 /api/* 호출·Firestore 직접 호출을 지우고 기존 v2 클라이언트(src/lib/v2·src/hooks/v2 의 useV2List·useV2Mutation 등)로 통합 브랜치의 v2 라우트를 부르게 한다. 화면마다 바꾼 파일·옛 호출→새 호출 대응을 REPORT 표로.
2. 서버에 없는 기능이 필요한 화면은 고치지 말고 "서버 필요: 어떤 라우트·필드" 로 REPORT 에 남긴다(가짜 데이터 금지).
3. E2E: 로컬 Supabase + 실제 앱 서버(scripts/spike 절차)로 **화면을 클릭해서** 입고 검수 저장 → 수불 잔액 재조회 → 이동 → 실사 승인을 실행하고, 네트워크에서 실제 v2 요청과 Idempotency-Key 헤더가 나간 것을 관측해 단언한다. 모의 응답 금지.
4. firebase-ratchet 가 줄었는지 숫자(전→후). 단위 시험 전체 `npx vitest run`·UI 전체·tsc·check_i18n 포그라운드, 원문 줄을 REPORT 에.
