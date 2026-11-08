---
intent: "W4 기반 S-U — 영업 CRM·견적·단가계약·수주 확정·반품 화면을 통합 v2 영업 서버에 연결하고 명함 OCR 사전고지 및 전송항목 선택을 포함하여 검증한다."
risk: medium
bundle: "CRM 리드부터 견적, 수주 확정, 반품 전이 및 명함 OCR까지 동일한 고객·주문 거래처 데이터와 상태 전이 생명주기를 공유하므로 한 화면 계약에서 직렬 연결한다."
owns:
  - "src/app/[lang]/orders/estimates/__tests__/estimates.ui.test.tsx"
  - "src/app/[lang]/orders/estimates/__tests__/estimatesNew.ui.test.tsx"
  - "src/app/[lang]/orders/estimates/components/EstimateDetailModal.tsx"
  - "src/app/[lang]/orders/estimates/components/EstimatesContent.tsx"
  - "src/app/[lang]/orders/estimates/components/useQuotationCatalog.ts"
  - "src/app/[lang]/orders/estimates/components/useQuotationDraft.ts"
  - "src/app/[lang]/orders/estimates/components/v2QuotationModel.ts"
  - "src/app/[lang]/orders/estimates/new/components/EstimateBasicInfo.tsx"
  - "src/app/[lang]/orders/estimates/new/components/EstimateItemsTable.tsx"
  - "src/app/[lang]/orders/estimates/new/components/EstimatesNewContent.tsx"
  - "src/app/[lang]/orders/estimates/new/page.tsx"
  - "src/app/[lang]/orders/estimates/new/types.ts"
  - "src/app/[lang]/orders/estimates/page.tsx"
  - "src/app/[lang]/orders/estimates/types.ts"
  - "src/app/[lang]/orders/quotations/__tests__/quotations.ui.test.tsx"
  - "src/app/[lang]/orders/quotations/components/QuotationForm.tsx"
  - "src/app/[lang]/orders/quotations/components/QuotationItemsTable.tsx"
  - "src/app/[lang]/orders/quotations/components/QuotationList.tsx"
  - "src/app/[lang]/orders/quotations/components/QuotationPrintModal.tsx"
  - "src/app/[lang]/orders/quotations/components/useQuotationForm.ts"
  - "src/app/[lang]/orders/quotations/components/useQuotations.ts"
  - "src/app/[lang]/orders/quotations/page.tsx"
  - "src/app/[lang]/orders/returns/components/PostReceiptReturnForm.tsx"
  - "src/app/[lang]/orders/returns/components/ReturnsContent.tsx"
  - "src/app/[lang]/orders/returns/page.tsx"
  - "src/app/[lang]/orders/sales-contracts/__tests__/salesContracts.ui.test.tsx"
  - "src/app/[lang]/orders/sales-contracts/page.tsx"
  - "src/app/[lang]/orders/sales-orders/components/SalesOrdersContent.tsx"
  - "src/app/[lang]/orders/sales-orders/page.tsx"
  - "src/app/[lang]/sales/[[...slug]]/page.tsx"
  - "src/app/[lang]/sales/error.tsx"
  - "src/app/[lang]/sales/layout.tsx"
  - "src/app/[lang]/sales/loading.tsx"
  - "src/app/[lang]/sales/samples/page.tsx"
  - "src/components/SCM/SalesOrderCreditInfo.tsx"
  - "src/components/SCM/SalesOrderDetailModal.tsx"
  - "src/components/SCM/SalesOrderForm.tsx"
  - "src/components/SCM/SalesOrderTable.tsx"
  - "src/components/SCM/salesOrderCopy.test.ts"
  - "src/components/SCM/salesOrderCopy.ts"
  - "src/components/SCM/edi/AsnPreviewModal.tsx"
  - "src/components/SCM/edi/asnPreview.logic.test.ts"
  - "src/components/SCM/edi/asnPreview.logic.ts"
  - "src/components/sales/CollectionFormModal.tsx"
  - "src/components/sales/CollectionFxFields.tsx"
  - "src/components/sales/CollectionsTab.tsx"
  - "src/components/sales/OrderApprovalsTab.tsx"
  - "src/components/sales/SalesClientWrapper.tsx"
  - "src/components/sales/SalesOrderImportPanel.tsx"
  - "src/components/sales/SalesTargetCard.tsx"
  - "src/components/sales/approvals/CompletedOrdersSection.tsx"
  - "src/components/sales/approvals/PendingOrdersSection.tsx"
  - "src/components/sales/approvals/PendingSalesOrdersSection.tsx"
  - "src/components/sales/collections/ClientReceivablesAccordion.tsx"
  - "src/components/sales/collections/CollectionLogsTable.tsx"
  - "src/components/sales/collections/CollectionSummaryCards.tsx"
  - "src/components/sales/contracts/ContractDetail.tsx"
  - "src/components/sales/contracts/ContractList.tsx"
  - "src/components/sales/contracts/ContractSignedField.tsx"
  - "src/components/sales/contracts/ConvertLinesTable.tsx"
  - "src/components/sales/contracts/ConvertToContractModal.tsx"
  - "src/components/sales/contracts/SalesContractPrint.tsx"
  - "src/components/sales/contracts/TerminateDialog.tsx"
  - "src/components/sales/contracts/contractScreens.logic.test.ts"
  - "src/components/sales/contracts/contractScreens.logic.ts"
  - "src/components/sales/contracts/convertModal.logic.test.ts"
  - "src/components/sales/contracts/convertModal.logic.ts"
  - "src/components/sales/contracts/useContractPreview.ts"
  - "src/components/sales/frames/SalesApprovalsFrame.tsx"
  - "src/components/sales/frames/SalesCollectionsFrame.tsx"
  - "src/components/sales/frames/SalesCrmFrame.tsx"
  - "src/components/sales/frames/SalesDashboardFrame.tsx"
  - "src/components/sales/frames/SalesOrdersFrame.tsx"
  - "src/components/sales/frames/SalesShipmentFrame.parts.test.ts"
  - "src/components/sales/frames/SalesShipmentFrame.parts.ts"
  - "src/components/sales/frames/SalesShipmentFrame.tsx"
  - "src/components/sales/frames/ShipmentAsnTable.tsx"
  - "src/components/sales/frames/crm/CrmCustomerModal.tsx"
  - "src/components/sales/frames/crm/CrmCustomersTab.tsx"
  - "src/components/sales/frames/crm/CrmLeadModal.tsx"
  - "src/components/sales/frames/crm/CrmLeadsTab.tsx"
  - "src/components/sales/frames/crm/CrmOpportunitiesTab.tsx"
  - "src/components/sales/frames/crm/CrmOpportunityModal.tsx"
  - "src/components/sales/frames/crm/crmCustomer.logic.test.ts"
  - "src/components/sales/frames/crm/crmCustomer.logic.ts"
  - "src/components/sales/frames/shipmentAsnRows.logic.test.ts"
  - "src/components/sales/frames/shipmentAsnRows.logic.ts"
  - "src/components/sales/frames/sub/OrderForm.tsx"
  - "src/components/sales/frames/sub/OrderList.tsx"
  - "src/components/sales/frames/sub/OrderListItemAccordion.tsx"
  - "src/components/sales/frames/sub/OrderListPaginationBar.tsx"
  - "src/components/sales/frames/sub/SalesCopilotSection.tsx"
  - "src/components/sales/frames/sub/SalesReceivablesTop3.tsx"
  - "src/components/sales/frames/sub/SalesRevenueChart.tsx"
  - "src/components/sales/frames/useSalesCrm.ts"
  - "src/components/sales/frames/useSalesDashboardStats.ts"
  - "src/components/sales/fxCollection.logic.test.ts"
  - "src/components/sales/fxCollection.logic.ts"
  - "src/components/sales/price-list/PriceForm.tsx"
  - "src/components/sales/price-list/PriceHistoryList.tsx"
  - "src/components/sales/price-list/PriceImportPanel.tsx"
  - "src/components/sales/price-list/PriceListFrame.tsx"
  - "src/components/sales/price-list/PriceSourceBadge.tsx"
  - "src/components/sales/price-list/exportPriceListExcel.ts"
  - "src/components/sales/price-list/priceListRow.logic.test.ts"
  - "src/components/sales/price-list/priceListRow.logic.ts"
  - "src/components/sales/report/SalesReportPanel.tsx"
  - "src/components/sales/report/salesReportExcel.ts"
  - "src/components/sales/report/useSalesReport.ts"
  - "src/components/sales/salesOrderImport.logic.test.ts"
  - "src/components/sales/salesOrderImport.logic.ts"
  - "src/components/sales/useSalesOrderImport.ts"
  - "src/components/samples/SampleCreateModal.tsx"
  - "src/components/samples/SampleDetailModal.tsx"
  - "src/components/samples/SampleHistoryTimeline.tsx"
  - "src/components/samples/SampleItemRow.tsx"
  - "src/components/samples/SampleListTable.tsx"
  - "src/components/samples/SampleStatsCards.tsx"
  - "src/components/samples/SampleStatusBadge.tsx"
  - "src/components/samples/sampleComponents.test.ts"
  - "src/components/samples/types.ts"
  - "src/components/samples/useSampleCreateForm.ts"
  - "src/hooks/sales-orders/salesOrderTypes.ts"
  - "src/hooks/sales/useClientPriceList.ts"
  - "src/hooks/sales/useClientReceivables.test.ts"
  - "src/hooks/sales/useClientReceivables.ts"
  - "src/hooks/sales/useSalesCatalogData.ts"
  - "src/hooks/sales/useSalesCollectionActions.ts"
  - "src/hooks/sales/useSalesDashboardData.ts"
  - "src/hooks/sales/useSalesOrderActions.ts"
  - "src/hooks/sales/useSalesReturns.ts"
  - "src/hooks/scm/useAsnPreview.ts"
  - "src/hooks/scm/useShipmentAsn.ts"
  - "src/hooks/useReturnProcessor.ts"
  - "src/hooks/useSalesDashboard.ts"
  - "src/hooks/useSalesOrders.parts.ts"
  - "src/hooks/useSalesOrders.ts"
  - "tests/e2e/w4/s.spec.ts"
  - "REPORT_W4_S-U.md"
owns_source: "2026-11-09 A:/lanes/pgr2int HEAD 3e31a2a604f3986b5db3083412b9eecf67a9a8e7. git -C A:/lanes/pgr2int ls-files 명령으로 추적 파일 목록을 확인하고 W4_BUNDLES.md 2절 및 B.2-S 절의 화면 파일과 전용 컴포넌트 훅을 추출하여 구성함."
verify: "npx.cmd tsc --noEmit -p . && npx.cmd vitest run --configLoader native -c vitest.ui.config.mts && npx.cmd playwright test tests/e2e/w4/s.spec.ts --project=chromium --workers=1 && node scripts/check_i18n.js && node scripts/harness/kst-guard.mjs && node scripts/harness/client-secret-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/firebase-ratchet.mjs && node scripts/harness/line-guard.mjs && node scripts/harness/audit-guard.mjs && npm.cmd run harness"
attempt: 2
prior_failure:
  - "1차 뒤 단위 시험 src/hooks/useOrdersBranchScope.test.ts 3건 실패(Supabase browser client requires a browser) — 화면 연결 중 지점 범위 훅이 브라우저 전용 Supabase 클라이언트를 직접 부르게 됨. 그리고 E2E(tests/e2e/w4/s.spec.ts)가 page.route 모의 응답이라 연결 증거가 아님."
open:
  - "실제 Upstage/Gemini 외부 OCR API 엔드포인트 연동 환경(API 키/엔드포인트)이 없으면 모의 safeFetch 응답으로 검증하며 실서버 배포 전 확인이 필요하다."
  - "수주 후 출하 의뢰는 L(물류) 계약, 수금/미결 연동은 F(회계) 계약 선행 또는 Mock 인계가 필요하다."
  - "견적/수주 출력 서식의 브라우저 인쇄 모달은 렌더링 확인으로 제한하며 PDF 서버 변환은 대상에서 제외한다."
---

## 실행 규칙과 소유 경계
기준은 A:/lanes/pgr2int의 HEAD(3e31a2a604f3986b5db3083412b9eecf67a9a8e7)다.
포그라운드로만 실행하며 백그라운드로 띄우고 기다리지 않는다. 하위 에이전트 실행을 금지한다. 커밋·push 금지. BOM 없이 저장한다.
단언 삭제·완화·압축 금지. 기준선 완화 금지. 설계 문서를 읽지 말고 본 계약에 명시된 사실에 근거하여 구현한다.
문자열 개수나 코드 라인 수로 v2 연결을 판정하지 않는다. 실제 네트워크 요청과 PG 행 변화를 검증한다.
소유권(owns)은 영업 화면 폴더, 전용 컴포넌트, 전용 훅, E2E 테스트, 보고서로 한정한다.
서버 라우트, DB 마이그레이션, 다국어 사전(locales), 자원 레지스트리, 공용 컴포넌트는 소유를 금지하며 수정이 필요한 경우 C(코어)에 제출 절로 인계한다.
특히 PLAN_I-U.txt와의 소유권 겹침을 0건으로 엄격히 유지한다.
시작 및 종료 시 git status --short 및 git diff --name-only를 대조하여 소유권 밖 파일 수정이 없음을 확인한다.

## 이미 있는 사실과 동결 인터페이스
통합 브랜치 A:/lanes/pgr2int에 S-S 서버가 병합되어 아래 엔드포인트가 실제 운영 가능하다:
- POST /api/v2/crm/ocr/business-card: 명함 OCR 추출 등록 (src/app/api/v2/crm/ocr/business-card/route.ts). file_id, selected_fields, notice_version('2026-11-08-v1'), consent_acknowledged(true), idempotency_key를 strict Zod로 검증받아 201 Created 및 { status: 'SUCCESS', ocr_job_id, parsed_fields }를 반환한다.
- GET /api/v2/crm/ocr/business-card/[id]: 명함 OCR 결과 조회 (src/app/api/v2/crm/ocr/business-card/[id]/route.ts). 원시 OCR 텍스트나 전체 응답은 은닉되고 허용된 선택 필드만 반환한다.
- POST /api/v2/sales-orders: 수주 생성 엔드포인트 (src/app/api/v2/sales-orders/route.ts). 품목 active 검증, 거래처 active 검증, 여신 한도 확인 후 DRAFT 상태로 생성하고 201 응답을 반환한다.
- POST /api/v2/sales-orders/[id]/confirm: 수주 확정 전이 (src/app/api/v2/sales-orders/[id]/confirm/route.ts). DRAFT -> APPROVED 원자 전이(200 OK)를 수행한다.
- POST /api/v2/sales/contracts/[id]/act: 계약 상태 전이 (src/app/api/v2/sales/contracts/[id]/act/route.ts). DRAFT -> ACTIVE -> SUSPENDED -> TERMINATED 단계를 전이한다.
- POST /api/v2/sales/crm/[id]/act: CRM 리드 적격(QUALIFIED) 및 거래처 전환(CONVERT) 원자 처리 (src/app/api/v2/sales/crm/[id]/act/route.ts).
- POST /api/v2/sales/quotations/[id]/convert: 견적 -> 수주 원자 전환 (src/app/api/v2/sales/quotations/[id]/convert/route.ts). FOR UPDATE 잠금 하에 1회만 수주로 전환하며, 동시 중복 요청 시 201 생성과 409 충돌을 반환한다.
- POST /api/v2/sales/returns: 반품 요청 생성 (src/app/api/v2/sales/returns/route.ts). 원 수주/출하 잔여 수량 초과(과반품)를 원천 차단한다.
- POST /api/v2/sales/returns/[id]/act: 반품 상태 전이 (src/app/api/v2/sales/returns/[id]/act/route.ts). REQUESTED -> APPROVED -> RECEIVED -> REFUNDED -> CLOSED 단계 전이를 검증한다.
- GET /api/v2/sales/summary: 영업 파이프라인 및 실적 요약 조회 (src/app/api/v2/sales/summary/route.ts).
- 범용 자원 라우트: GET /api/v2/r/sales-quotations, sales-quotation-lines, sales-orders, sales-order-lines, sales-returns, sales-return-lines, sales-contracts, price-lists, price-rules, crm-leads, crm-opportunities, sales-targets, sample-requests.

## 명함 OCR 화면 필수 규격 (사전 고지 및 전송 항목 선택)
영업 CRM 명함 등록 화면(CrmCustomerModal, CrmLeadModal)은 개인정보 보호법 및 서비스 보안 가이드라인에 따라 아래 두 가지 요소를 필수적으로 UI에 구현해야 한다:
1. 처리 업체 사전 고지 안내 문구 및 동의 수집:
   - 처리 업체: Google Gemini / Upstage Document Digitization
   - 처리 목적: 영업 명함 연락처 등록을 위한 텍스트 추출
   - 보유 기간: 추출 즉시 원본 폐기, 추출 이력 30일 보관
   - 고지 버전: '2026-11-08-v1' 고정 표시
   - 동의 확인: 필수 동의 체크박스(consent_acknowledged: true)를 배치하며, 미동의 시 명함 업로드 및 OCR 요청 버튼이 비활성화된다.
2. 전송 항목 선택(Selected Fields) 인터페이스:
   - 사용자가 전송할 항목을 직접 선택할 수 있는 체크박스 그룹을 제공한다.
   - 허용 선택 항목(ALLOWED_EXTRACT_FIELDS): 회사명(company_name), 담당자명(contact_name), 이메일(email), 전화번호(phone), 주소(address), 직책/부서(title).
   - 기본 선택값: 회사명, 담당자명, 이메일이 기본으로 체크되어 있어야 한다.
   - 민감정보 전송 원천 차단: 주민등록번호, 계좌번호, 카드번호 등 개인식별/금융 민감정보는 선택할 수 없으며 전송 항목에서 제외된다는 안내 경고문을 명시한다.
   - 비선택 필드는 서버로 전송되지 않으며 응답 결과에서도 제외된다.

## 할 일 1번 — 실패하는 시험 먼저
1. tests/e2e/w4/s.spec.ts 작성: 실제 브라우저 셸 로그인 상태에서 영업 화면 전체를 관통하는 시나리오를 구성하고 실패를 먼저 관측한다:
   - 명함 OCR 추출: CRM 화면 진입 -> 명함 이미지 선택 -> 처리 업체 고지 확인 및 동의 체크 -> 전송 항목 선택(회사명, 담당자명, 이메일) -> OCR 실행 클릭 -> POST /api/v2/crm/ocr/business-card 호출 및 Idempotency-Key 관측 -> 결과 반환 후 입력 폼 자동 채움 확인.
   - 고지 미동의 또는 항목 미선택 시 전송 차단(클라이언트 에러 및 네트워크 요청 0회) 관측.
   - 견적서 작성 및 수주 전환: 신규 견적 작성 -> 머리글 및 복수 행 입력 -> 저장 -> '수주로 전환' 클릭 시 POST /api/v2/sales/quotations/[id]/convert 호출 및 Idempotency-Key 관측 -> 생성된 수주 상세 페이지 이동 확인.
   - 수주 확정: 수주 상세에서 '확정' 버튼 클릭 시 POST /api/v2/sales-orders/[id]/confirm 호출 및 APPROVED 전이 관측.
   - 반품 처리: 원 수주 선택 -> 반품 수량 입력(원 수주 수량 초과 시 클라이언트 차단) -> 반품 등록 -> 단계별 승인(APPROVED) 및 입고 확인(RECEIVED) 상태 전이 관측.
   - CRM 파이프라인: 리드 생성 -> 적격 평가(QUALIFIED) -> 거래처 전환(CONVERT) 클릭 시 거래처 목록에 등록 관측.
2. 단위/컴포넌트 시험 검증:
   - src/app/[lang]/orders/estimates/__tests__/estimates.ui.test.tsx: 견적서 저장 및 전환 실패 확인.
   - src/app/[lang]/orders/quotations/__tests__/quotations.ui.test.tsx: 견적 인쇄 및 단가 계산 v2 연결 실패 확인.
   - src/app/[lang]/orders/sales-contracts/__tests__/salesContracts.ui.test.tsx: 계약 전이 v2 연결 실패 확인.
   - src/components/sales/frames/crm/crmCustomer.logic.test.ts: 명함 OCR 고지 버전 누락 시 요청 차단 실패 확인.
3. 시험 실행 명령: npx.cmd vitest run --configLoader native -c vitest.ui.config.mts src/app/[lang]/orders/estimates src/app/[lang]/orders/quotations src/app/[lang]/orders/sales-contracts src/components/sales src/hooks/sales

## 할 일 2번 — 화면별 v2 서버 연결 명세
1. 견적서 관리 화면 ([lang]/orders/estimates, [lang]/orders/estimates/new, [lang]/orders/quotations):
   - EstimatesContent 및 EstimatesNewContent에서 v1 경로를 제거하고 v2QuotationModel과 GET/POST /api/v2/r/sales-quotations를 연결한다.
   - QuotationForm 및 EstimateItemsTable에서 머리글+복수 행 원자 저장을 보장한다.
   - 견적서 상세에서 '수주 전환' 클릭 시 POST /api/v2/sales/quotations/[id]/convert를 호출하고 409 충돌 시 이미 전환되었음을 사용자에게 알린다.
2. 수주 관리 화면 ([lang]/orders/sales-orders):
   - SalesOrdersContent 및 SalesOrdersFrame에서 GET /api/v2/sales-orders 및 GET /api/v2/r/sales-order-lines를 연결한다.
   - SalesOrderForm에서 품목 및 거래처 선택 시 유효 상태를 확인하고, 여신 한도 초과 시 경고 모달을 노출한다.
   - '수주 확정' 액션 시 POST /api/v2/sales-orders/[id]/confirm을 호출하여 APPROVED 상태로 변경한다.
3. 반품 관리 화면 ([lang]/orders/returns):
   - ReturnsContent 및 PostReceiptReturnForm에서 원 수주 잔여 수량을 조회하여 초과 반품을 방지한다.
   - 반품 등록 시 POST /api/v2/sales/returns를 호출하고, 이후 검수/환불 전이 시 POST /api/v2/sales/returns/[id]/act를 호출한다.
4. 판매 계약 관리 화면 ([lang]/orders/sales-contracts):
   - ContractDetail, ConvertToContractModal에서 POST /api/v2/sales/contracts/[id]/act를 연결하여 DRAFT -> ACTIVE -> SUSPENDED -> TERMINATED 전이를 수행한다.
5. CRM 리드·기회 및 명함 OCR 화면 ([lang]/sales/[[...slug]]):
   - SalesCrmFrame, CrmCustomersTab, CrmLeadsTab, CrmOpportunitiesTab에서 GET /api/v2/r/crm-leads, crm-opportunities를 연결한다.
   - CrmCustomerModal 및 CrmLeadModal에 명함 OCR 모달을 통합하고, 사전 고지 문구/동의 체크박스/전송 항목 선택 UI를 렌더링한다.
   - 파일 업로드 완료 후 반환된 file_id와 선택 필드를 담아 POST /api/v2/crm/ocr/business-card를 호출하고, 응답 결과(parsed_fields)를 입력 폼에 바인딩한다.
6. 샘플 요청 화면 ([lang]/sales/samples):
   - SampleCreateModal 및 SampleListTable에서 GET/POST /api/v2/r/sample-requests를 연결한다.

## 할 일 3번 — 컴포넌트·훅·상태 관리 및 멱등성
1. 전용 훅 갱신 (src/hooks/sales/, src/hooks/sales-orders/):
   - useSalesDashboardData.ts: GET /api/v2/sales/summary 및 실적 지표를 캐싱하고 거래처 변경 시 갱신한다.
   - useSalesOrderActions.ts: 수주 생성, 수정, 확정 요청 시 x-company-id, x-branch-id 및 Idempotency-Key를 주입한다.
   - useSalesReturns.ts: 반품 요청 및 액션 전이를 안전하게 래핑한다.
2. 멱등성(Idempotency) 보장:
   - 견적 수주 전환, 수주 확정, 반품 등록, 명함 OCR 요청의 모든 변경 액션에 Idempotency-Key를 부여한다.
   - 네트워크 재전송이나 사용자의 반복 클릭 시에도 업무 행 중복 생성이 0건임을 단언한다.
   - 401 토큰 만료 후 세션 갱신이 발생해도 원래 요청의 멱등 키와 작성 데이터를 그대로 유지하여 재전송한다.
3. Firebase 및 구형 DTO 완전 제거:
   - owns 목록 내 모든 파일에서 firebase, firestore, getDoc, setDoc, collection, doc import를 완전히 제거한다.
   - v1 API 경로(/api/sales/..., /api/crm/...) 호출부를 전면 제거하고 /api/v2/ 엔드포인트로 대체한다.
   - Firestore FeatureFlags 의존성을 제거하고 v2 설정 기반 플래그로 전환한다.

## 보안과 인계 (C 제출 절)
1. 보안 수칙:
   - 명함 이미지 및 OCR 결과에 포함될 수 있는 개인식별정보(주민등록번호 등)가 로그, Sentry, URL 쿼리스트링에 남지 않도록 마스킹 처리한다.
   - 외부 OCR API를 화면에서 직접 fetch하지 않으며 오직 서버의 안전한 v2 프록시 엔드포인트를 통해서만 호출한다.
   - 거래처 여신 한도나 수주 단가 계산을 클라이언트에서 조작할 수 없도록 서버 응답 값과 불변식을 대조한다.
2. C(코어) 제출 절 (공용 자원 변경 필요 시):
   - 명함 OCR 안내 문구 및 동의 항목 신규 다국어 번역 키: src/locales/{ko,en,ja,zh}.json에 직접 커밋하지 않고 REPORT_W4_S-U.md의 'C 다국어 제출 목록'에 정적 키와 언어별 번역을 명시하여 C 레인에 인계한다.
   - 공용 SCM 위젯이나 공용 테이블 컴포넌트 수정이 필요한 경우: 해당 파일 수정을 금지하고 제안 변경 내역을 C에 제출한다.
   - DDL 권한(ocr_extraction_log INSERT 권한 등) 추가 요청: 신규 마이그레이션이 필요한 사항은 C 코어 팀에 전달한다.

## 완료 판정 명령
1. 포그라운드 실행 순서:
   - 1단계: npx.cmd vitest run --configLoader native -c vitest.ui.config.mts src/app/[lang]/orders/estimates src/app/[lang]/orders/quotations src/app/[lang]/orders/returns src/app/[lang]/orders/sales-contracts src/app/[lang]/orders/sales-orders src/app/[lang]/sales src/components/SCM src/components/sales src/components/samples src/hooks/sales
   - 2단계: npx.cmd tsc --noEmit -p .
   - 3단계: npx.cmd playwright test tests/e2e/w4/s.spec.ts --project=chromium --workers=1
   - 4단계: node scripts/check_i18n.js
   - 5단계: node scripts/harness/client-secret-guard.mjs
   - 6단계: node scripts/harness/firebase-ratchet.mjs (기존 수치 대비 owns 내 제거 확인)
   - 7단계: node scripts/harness/line-guard.mjs (200줄 초과 파일 0개)
   - 8단계: node scripts/harness/kst-guard.mjs 및 audit-guard.mjs
2. REPORT_W4_S-U.md 작성 항목:
   - 실패 시험 먼저 재현 로그 원문 (TDD 증적)
   - 명함 OCR 사전 고지 및 전송 항목 선택 UI 렌더링/동작 증거
   - 수정/생성된 owns 파일 전수 목록 및 줄 수
   - 각 게이트별 실제 포그라운드 실행 명령어와 exit code
   - Playwright E2E 네트워크 탭 관측 증거 (실제 v2 경로, HTTP 메서드, Idempotency-Key 관측 로그)
   - Firebase import 제거량 및 래칫 수치
   - C 레인 제출 항목 목록 (번역키, 공용 인계 사항)

## 2차 (attempt 2) — 이 절만 하면 된다
설계 문서는 읽지 마라. 1차 구현(화면 29개 v2 연결)은 커밋돼 있다.
1. owns 추가: src/hooks/useOrdersBranchScope.ts, src/hooks/useOrdersBranchScope.test.ts. 훅이 Supabase 브라우저 클라이언트를 직접 만들지 말고 기존 v2 인증 계층(src/lib/v2/auth.ts 의 getAccessToken·setAuthProviderForTest 주입)을 쓰게 고친다. 시험 3건은 그 주입으로 통과해야 한다(단언 삭제·완화 금지).
2. tests/e2e/w4/s.spec.ts 에서 page.route·route.fulfill·page.evaluate(fetch) 로 /api/v2 를 꾸미는 부분을 없애고, 로컬 Supabase + 실제 앱 서버(scripts/spike 절차)에서 견적→수주 저장을 화면 클릭으로 실행해 실제 v2 요청·Idempotency-Key 를 관측한다. 로컬 Supabase 를 띄울 수 없으면 그 사실을 REPORT 에 쓰고 E2E 는 "미실행"(통과라고 쓰지 마라). WSL 종료·Docker 재시작 금지.
3. 단위 전체 `npx vitest run`·UI 전체·tsc 포그라운드, 원문 줄을 REPORT 에. branchMultiSelect·hqLiteralGuard 실패 2건은 다른 계약(XFIX)이 고치는 중이니 이 레인에서 고치지 마라(남아 있어도 된다고 REPORT 에 명시).
