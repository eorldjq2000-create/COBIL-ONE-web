---
intent: PGR10-KFIX2 — 화면 연결 K1~K7 통합 후 전체 하네스에서 새로 깨진 i18n 래칫 3종과 KST 래칫 1건을 되돌리고, 검수 잔여 소형 결함 2건을 한 계약으로 묶어 고친다.
risk: medium
bundle: i18n 래칫(미등록 키 500·동적 t 140/92·하드코딩 한글 511/466) + KST C 1건 + 검수 잔여 2건(알림 전체 읽음 거짓 성공, SCM 입고대기 100건 제한)을 한 계약으로 묶음
owns:
  - src/locales/ko.json
  - src/components/qms/tabs/QmsSpecsTab.tsx
  - src/components/AlarmCenter.tsx
  - "src/components/alarm-center/**"
  - "src/components/collaboration/__tests__/**"
  - "src/app/[lang]/scm/components/ScmDashboardContent.tsx"
  - "src/app/[lang]/scm/__tests__/**"
  - REPORT_PGR10-KFIX2.md
  - "src/app/[lang]/analytics/bi/components/BiContent.tsx"
  - "src/app/[lang]/board/notice/NoticeCard.tsx"
  - "src/app/[lang]/board/notice/NoticeModal.tsx"
  - "src/app/[lang]/collaboration/assets/components/AsPartsDeductCard.tsx"
  - "src/app/[lang]/collaboration/assets/components/ResignationMigrationCard.tsx"
  - "src/app/[lang]/collaboration/assets/components/VehicleLimitCard.tsx"
  - "src/app/[lang]/collaboration/components/CollaborationContent.tsx"
  - "src/app/[lang]/finance/components/NetIncomeCard.tsx"
  - "src/app/[lang]/finance/expenses/ExpenseCardRecords.tsx"
  - "src/app/[lang]/hr/contracts/components/ContractPrintModal.tsx"
  - "src/app/[lang]/hr/contracts/components/ContractsContent.tsx"
  - "src/app/[lang]/hr/evaluation/components/EvaluationContent.tsx"
  - "src/app/[lang]/hr/insurances/components/HrInsurancesContent.tsx"
  - "src/app/[lang]/hr/insurances/filing/BatchActions.tsx"
  - "src/app/[lang]/hr/insurances/filing/CreateBatchDialog.tsx"
  - "src/app/[lang]/hr/insurances/filing/FiledDialog.tsx"
  - "src/app/[lang]/hr/insurances/filing/FilingSection.tsx"
  - "src/app/[lang]/hr/insurances/filing/RrnEntryDialog.tsx"
  - "src/app/[lang]/hr/mbo/components/MboContent.tsx"
  - "src/app/[lang]/hr/recruiting/components/JobCreationModal.tsx"
  - "src/app/[lang]/hr/recruiting/components/RecruitingContent.tsx"
  - "src/app/[lang]/hr/recruiting/components/SarExtractionModal.tsx"
  - "src/app/[lang]/hr/recruiting/logs/components/RecruitingLogsContent.tsx"
  - "src/app/[lang]/hr/wbs-timesheet/components/WbsTimesheetContent.tsx"
  - "src/app/[lang]/hr/withholding/page.tsx"
  - "src/app/[lang]/hr/year-end/components/YearEndContent.tsx"
  - "src/app/[lang]/meetings/[meeting_id]/MeetingRoomContent.tsx"
  - "src/app/[lang]/orders/estimates/components/EstimateDetailModal.tsx"
  - "src/app/[lang]/orders/estimates/components/EstimatesContent.tsx"
  - "src/app/[lang]/orders/inbound/components/InboundContent.tsx"
  - "src/app/[lang]/orders/inbound/inspect/components/InboundInspectContent.tsx"
  - "src/app/[lang]/orders/inventory-audit/components/InventoryAuditContent.tsx"
  - "src/app/[lang]/orders/quotations/components/QuotationList.tsx"
  - "src/app/[lang]/orders/quotations/components/QuotationPrintModal.tsx"
  - "src/app/[lang]/production/equipment/components/EquipmentContent.tsx"
  - "src/app/[lang]/production/equipment/components/MicroStopModal.tsx"
  - "src/app/[lang]/production/qc/components/QcJudgmentModal.tsx"
  - "src/app/[lang]/settings/billing/components/BillingSummaryCard.tsx"
  - "src/app/[lang]/settings/billing/components/tabs/SubscriptionModuleTab.tsx"
  - "src/app/[lang]/settings/billing/components/useBillingPaymentActions.ts"
  - "src/app/[lang]/settings/compliance/components/ComplianceContent.tsx"
  - "src/components/DashboardCalendar.tsx"
  - "src/components/alarm-center/AlarmItemList.tsx"
  - "src/components/collaboration/CollabDashboardSection.tsx"
  - "src/components/collaboration/CollabTasksSection.tsx"
  - "src/components/collaboration/MeetingsPanel.tsx"
  - "src/components/collaboration/UnavailableFeature.tsx"
  - "src/components/docs/DocLinkModal.tsx"
  - "src/components/docs/DocList.tsx"
  - "src/components/docs/DocUploadModal.tsx"
  - "src/components/finance/ExpenseCalendarGrid.tsx"
  - "src/components/finance/ExpenseSummaryCards.tsx"
  - "src/components/helpdesk/HelpdeskDetailModal.tsx"
  - "src/components/helpdesk/HelpdeskIntakeModal.tsx"
  - "src/components/helpdesk/HelpdeskMain.tsx"
  - "src/components/hr/BranchManagementModal.tsx"
  - "src/components/hr/EducationComplianceWidget.tsx"
  - "src/components/hr/HrLeaveTab.tsx"
  - "src/components/hr/HrPayrollFormModal.tsx"
  - "src/components/hr/HrPayrollList.tsx"
  - "src/components/hr/HrPayrollTab.tsx"
  - "src/components/hr/HrPending.tsx"
  - "src/components/hr/HrV2Attendance.tsx"
  - "src/components/hr/HrV2Overview.tsx"
  - "src/components/hr/LeavePolicyPanel.tsx"
  - "src/components/hr/LeaveSummaryCards.tsx"
  - "src/components/hr/compliance/LaborCalculators.tsx"
  - "src/components/hr/compliance/SeverancePanel.tsx"
  - "src/components/inventory/serials/SerialLedgerContent.tsx"
  - "src/components/production/crp/CrpContainer.tsx"
  - "src/components/production/forecast/ForecastContainer.tsx"
  - "src/components/production/frames/ProductionDashboardFrame.tsx"
  - "src/components/projects/ProjectDetailView.tsx"
  - "src/components/projects/ProjectList.tsx"
  - "src/components/projects/ProjectMain.tsx"
  - "src/components/projects/ProjectStatusModal.tsx"
  - "src/components/qms/modals/QmsInspectionEntryModal.tsx"
  - "src/components/qms/modals/QmsSpecEditorModal.tsx"
  - "src/components/rental/RentalBillingTab.tsx"
  - "src/components/rental/RentalContractList.tsx"
  - "src/components/rental/RentalContractModal.tsx"
  - "src/components/rental/RentalDetailModal.tsx"
  - "src/components/settings/CompanyProfileSection.tsx"
  - "src/components/trade/TradePending.tsx"
  - "src/components/trade/imports/ImportCostsAndLandedTab.tsx"
  - "src/components/trade/imports/ImportCustomsTab.tsx"
  - "src/components/trade/imports/ImportShipmentList.tsx"
  - "src/components/trade/imports/ImportShipmentTab.tsx"
  - "src/components/trade/imports/ImportStatusBadge.tsx"
  - "src/components/trade/imports/ShipmentFields.tsx"
  - "src/components/trade/tradeDocList.logic.ts"
  - "src/components/warehouse/AbcXyzPanel.tsx"
  - "src/components/warehouse/MasterItemsPanel.tsx"
  - "src/components/warehouse/StockBalancesPanel.tsx"
  - "src/components/warehouse/StockMovementsPanel.tsx"
  - "src/components/warehouse/WarehouseDataState.tsx"
  - "src/components/warehouse/clients/ClientsTable.tsx"
  - "src/components/warehouse/clients/PartiesPanel.tsx"
  - "src/components/warehouse/locations/LocationManagerModal.tsx"
  - "src/components/warehouse/valuation/MovingAverageValuation.tsx"
owns_source: 클로드 확인(11-08 12:20, rebuild/pgr2-int 303c79e4) — npm run harness 실측. i18n: node scripts/check_i18n.js 가 미등록 키 500(기준 0, ko.json 에 없는 t('한국어') 정적 키), 동적 t(식별자) 140(기준 92), 하드코딩 한글 JSX 511(기준 466). 위 owns 의 tsx/ts 파일 목록은 재구성 브랜치(origin/main 과의 merge-base c62440da 이후)가 바꾼 파일 중 check_i18n.js 와 같은 정규식으로 하드코딩 한글(68파일, 101건) 또는 동적 t 호출(46파일, 64건)이 잡히는 파일만 기계적으로 뽑은 것. KST: scripts/harness/kst-guard.mjs C(JSX 안 toISOString) 실측 2 로 기준 1 초과, 새로 생긴 것은 src/components/qms/tabs/QmsSpecsTab.tsx:58 valid_to 에 new Date().toISOString().slice(0,10)(UTC 날짜, PGR9-K4 dbe2e89e 에서 들어옴). 알림: src/components/AlarmCenter.tsx 전체 읽음 처리 뒤 readAll 결과와 상관없이 toast.success(alarm-center/useNotificationInbox.ts:36-42 readAll 은 실패를 actionError 로만 남김). SCM: ScmDashboardContent.tsx 의 purchase-orders v2List limit 100 으로 입고대기 수를 세어 100건 넘으면 적게 셈.
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.ui.config.mts && node scripts/check_i18n.js && node scripts/harness/kst-guard.mjs && node scripts/harness/line-guard.mjs && npx eslint src/components/qms/tabs/QmsSpecsTab.tsx src/components/AlarmCenter.tsx src/components/alarm-center "src/app/[lang]/scm/components/ScmDashboardContent.tsx" --ext .ts,.tsx --max-warnings=0 && git diff --quiet HEAD -- scripts/check_i18n.js scripts/harness
attempt: 1
open:
  - none
---

**먼저 A:/lanes/_K_RULES.md 를 끝의 "금지 목록"까지 읽어라.** REPORT 파일 이름은 REPORT_PGR10-KFIX2.md. 포그라운드로만, 하위 에이전트 금지, 커밋·push 금지, BOM 없이(ko.json 포함 — 저장 후 첫 3바이트가 EF BB BF 이면 안 된다). owns 밖 수정 금지. **scripts/check_i18n.js·scripts/harness/** (baseline.json·kst-baseline.json 포함) 수정 금지 — 기준선을 올려 통과시키는 것은 실패다.** 화면 동작·문구 뜻·레이아웃 재작성 금지(번역 키 감싸기와 아래 항목만).

## 할 일 (목표: check_i18n.js 와 kst-guard.mjs 가 exit 0)
1. 미등록 키: `node scripts/check_i18n.js` 출력의 "Missing key" 전부를 src/locales/ko.json 에 키=값(같은 한국어 문장)으로 추가. 출력이 500 에서 잘릴 수 있으니 추가 후 다시 돌려 0 이 될 때까지 반복. 기존 키의 값은 바꾸지 마라. JSON 정렬·들여쓰기는 기존 파일 형식 그대로.
2. 하드코딩 한글 JSX(511 → 466 이하): owns 의 .tsx 파일에서 JSX 글자·aria-label/placeholder/title/alt·{'한국어'} 를 t('같은 문장') 으로 감싸고 키를 ko.json 에 추가. 한 파일 안 useLanguage 의 t 가 없으면 그 컴포넌트가 이미 쓰는 번역 훅을 쓴다.
3. 동적 t(식별자) (140 → 92 이하): owns 파일의 t(변수)·t(`템플릿`)·t('a'+b) 를 정적 키로 바꾼다. 상태값 표시는 값별 정적 t('...') 를 가진 매핑(switch 또는 객체 안에서 t('초안') 처럼 정적 호출)으로. 템플릿 문장은 t('…{n}…') 정적 키 + 치환으로(번역 훅이 치환을 지원하지 않으면 정적 앞뒤 문장을 따로 t() 로). **우회 금지**: t 를 다른 이름으로 바꿔 부르기(const tr = t; tr(x)), 문자열을 쪼개 정규식을 피하기, 번역 없이 원문을 그대로 그리기로 바꾸기는 실패다.
4. KST: QmsSpecsTab.tsx:58 의 UTC 날짜를 이 저장소의 KST 날짜 헬퍼(toKstDateString 등 — src/lib 에서 grep 으로 찾아 재사용)로.
5. 알림 전체 읽음: useNotificationInbox 의 readAll 이 성공 여부(boolean)를 돌려주게 하고, AlarmCenter 는 true 일 때만 성공 토스트, false 면 오류 토스트. 시험 1개(일부 실패 → 성공 토스트 없음).
6. SCM 입고대기: purchase-orders 를 status 필터(ISSUED·PARTIALLY_RECEIVED, 자원 filters 에 status 가 있는지 src/server/resources/domains/sales_purchase_purchase_orders.ts 에서 확인)로 요청하거나, 응답에 다음 페이지가 있으면 끝까지 읽어서 센다. 셀 수 없으면 null("준비 중"). 시험 1개(101건 이상).

## REPORT_PGR10-KFIX2.md
항목별 바꾼 파일 수·대표 파일:줄, check_i18n.js 세 수치(전·후), kst-guard 수치(전·후), 시험 이름, verify 각 명령 exit code·통과 수 원문.
