# PGR10-KFIX2 실행 보고

2026-11-08 · 작업트리 `A:/lanes/pgr10-kfix2` · 브랜치 `rebuild/pgr10-kfix2`.
PLAN.md 순서대로 재개했다. 시작 시 AlarmCenter·useNotificationInbox·QmsSpecsTab 3개 파일에 선행 수정이 있었다.
전체 하네스·커밋·push·배포·하위 에이전트는 실행하지 않았다. 시험은 포그라운드 CLI로만 실행했다.
변경 85개 파일 = 아래 소스 80개 + `src/locales/ko.json` + 시험 3개 + 이 REPORT 1개. 모두 owns 안이다.
기존 `.handoff-snapshot.json`, `_prod_batches/AGY-pgr10-kfix2-1/`, `agy_run.log`는 그대로 두었다.

## 계약 항목별 결과

| 항목 | 바꾼 파일 수 | 대표 위치와 결과 |
|---|---:|---|
| 1. 미등록 키 | 1 | `src/locales/ko.json:10369`부터 최초 누락 501개와 정적화에 필요한 키를 추가했다. 총 614개 추가, 기존 키·값은 깊은 비교로 전부 동일하다. |
| 2. 한글 JSX | 40 | 50곳을 정적 번역으로 감쌌다. `src/components/qms/modals/QmsSpecEditorModal.tsx:104`의 placeholder 등. 문구·공백·레이아웃을 유지했다. |
| 3. 동적 호출 | 38 | 48호출 감소. `src/components/finance/ExpenseCalendarGrid.tsx:30` 머리글, `src/app/[lang]/hr/mbo/components/MboContent.tsx:20` 값별 매핑, 템플릿 5곳은 정적 키 + replace 콜백으로 치환했다. |
| 4. KST | 1 | 선행 수정 `src/components/qms/tabs/QmsSpecsTab.tsx:59`의 `toKstDateString()` 재사용을 확인했다. |
| 5. 전체 읽음 | 코드 2 + 시험 1 | `src/components/alarm-center/useNotificationInbox.ts:36`이 boolean을 반환한다. `src/components/AlarmCenter.tsx:55`는 true일 때만 성공 토스트, false면 오류 토스트를 표시한다. |
| 6. SCM 입고대기 | 코드 1 + 시험 2 | `src/app/[lang]/scm/components/ScmDashboardContent.tsx:18`에서 limit 100·offset 페이지를 끝까지 읽고 ISSUED·PARTIALLY_RECEIVED의 고유 id를 센다. 실패·잘못된 페이지·진행 없는 페이지는 null이다. |

항목별 파일 수는 중복을 포함한다. JSX와 동적 호출 대상은 합계 76개 소스 파일이다.
SCM 기존 시험 1개에는 실제 응답 규격인 limit·offset을 보강하고 번역 목의 함수 참조를 안정화했다. 기존 단언은 유지했다.
헬프데스크 priority는 자원에서 자유 문자열이므로 `t(row.priority)`를 유지했다. 정상적인 사용자 값을 고정 열거형으로 제한하지 않았다.
번역 함수 별칭·문자열 분할·원문 출력으로의 교체는 사용하지 않았다. 체크 스크립트와 모든 기준선은 수정하지 않았다.

## 전후 실측

| 검사 | 재개 전 | 최종 | 기준 |
|---|---:|---:|---:|
| 미등록 일반 키 | 501 | 0 | 0 |
| 동적 t 호출 | 140 | 92 | 92 |
| 한글 JSX | 511 | 461 | 466 |
| 등록 번역 키 | 10308 | 10922 | 기존 값 불변 |
| KST A / B / C | 69 / 1 / 1 | 69 / 1 / 1 | 82 / 2 / 1 |
| 200줄 초과 TS/TSX | 미측정 | 0 | 0 |

PLAN의 미등록 키 500개와 달리 재개 시 실제 실행은 501개였다. 선행 실행에서 추가한 오류 토스트 키도 포함했다.
KST C는 계약·HEAD에서 2건이지만 재개 시에는 선행 수정으로 이미 1건이었다. 최종도 1건이며 기준선은 그대로다.

## verify 실행 결과

Windows PowerShell이 npx.ps1 실행을 차단하여 같은 실행 파일의 npx.cmd를 사용했다.
Vite의 기본 설정 번들은 공유 node_modules/.vite-temp 쓰기 권한 때문에 시작 실패했다. native 로더와 캐시 비활성 옵션으로 동일 설정·수집 범위를 실행했다.
현재 ESLint는 flat config여서 --ext를 거부한다. 이 옵션만 빼고 저장소의 동일 flat config를 적용했다.

| 실행한 명령 | exit | 결과 원문 또는 stdout |
|---|---:|---|
| `npx tsc --noEmit -p .` | 1 | `PSSecurityException / UnauthorizedAccess` — npx.ps1 실행 정책 |
| `npx.cmd tsc --noEmit -p .` | 0 | stdout 없음. 최종 소스 변경 후 다시 확인했다. |
| `npx.cmd vitest run -c vitest.ui.config.mts` | 1 | `EPERM: operation not permitted, open ...node_modules\\.vite-temp\\vitest.ui.config.mts.timestamp-...` — 시험 시작 전 실패 |
| `npx.cmd vitest run -c vitest.ui.config.mts --configLoader native --no-cache` | 0 | `Test Files  68 passed (68)` / `Tests  219 passed (219)` |
| `node scripts/check_i18n.js` | 0 | `Other missing keys count (0)` / `Dynamic t(identifier) calls count (92)` / `Hardcoded Korean JSX count (461)` |
| `node scripts/harness/kst-guard.mjs` | 0 | `[kst-guard] 실측치: A(toLocale)=69, B(+9h)=1, C(JSX toISO)=1` |
| `node scripts/harness/line-guard.mjs` | 0 | `[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)` |
| `npx.cmd eslint src/components/qms/tabs/QmsSpecsTab.tsx src/components/AlarmCenter.tsx src/components/alarm-center "src/app/[lang]/scm/components/ScmDashboardContent.tsx" --ext .ts,.tsx --max-warnings=0` | 1 | `Invalid option '--ext'` / `You're using eslint.config.js` |
| 위 ESLint 명령에서 `--ext .ts,.tsx`만 제거 | 0 | stdout 없음 |
| 변경 TS/TSX 전체를 `node node_modules/eslint/bin/eslint.js <git diff 및 신규 시험 경로들> --max-warnings=0`로 검사 | 0 | `Changed TypeScript files checked: 83` |
| `git diff --quiet HEAD -- scripts/check_i18n.js scripts/harness` | 0 | diff 없음 |
| `git diff --check` | 0 | 공백 오류 없음 |
| `npx.cmd vitest run -c vitest.config.mts src/components/trade/tradeDocList.logic.test.ts src/components/trade/imports/importRender.test.ts --configLoader native --no-cache --maxWorkers 1` | 0 | `Test Files  2 passed (2)` / `Tests  14 passed (14)` |

UI 최종 실행 원문:
```text
 Test Files  68 passed (68)
      Tests  219 passed (219)
   Start at  13:52:51
   Duration  86.39s (transform 2.47s, setup 0ms, import 21.03s, tests 8.92s, environment 45.59s)
```
i18n 원문: `0 corrupted question-mark entries in ko.json.`, `0 dot-notation translation keys missing.`, `All i18n checks passed cleanly!`
i18n의 기존 한글 상수 객체 WARN 6개와 Node의 localStorage ExperimentalWarning은 남아 있으며 실패는 없다.

## 추가한 시험

- `src/components/alarm-center/__tests__/alarmReadAll.ui.test.tsx:32`: “일부 실패=true일 때 실제 쓰기 결과에 맞는 토스트만 표시한다” — 성공 1건·409 실패 1건, 성공 토스트 없음, PATCH 본문·멱등성 키 확인.
- 같은 시험의 일부 실패=false — 모든 쓰기 성공 시 성공 토스트만 표시.
- `src/app/[lang]/scm/__tests__/scmPagination.ui.test.tsx:32`: “101건의 입고대기를 끝 페이지까지 읽고 미발행 발주는 제외한다” — offset 0·100 및 회사 헤더 확인.
- 같은 시험의 201건 — offset 0·100·200 확인.
- 같은 파일의 failed-page — 두 번째 페이지 403이면 부분 합계 대신 준비 중.
- 같은 파일의 invalid-page — 두 번째 페이지 offset이 잘못되면 준비 중.

## 자원과 호출부 전수 확인

발주 `src/server/resources/domains/sales_purchase_purchase_orders.ts:36`의 listColumns에 status, :45의 filters에 status가 있다. 기존 상태 판정을 유지하는 전체 페이지 방식으로 구현했다.
알림 `src/server/resources/domains/groupware_service_doc_noti.ts`의 notification-inboxes 열과 updateSchema를 확인했다. 시험은 공통 id·row_version 및 실제 목록 열만 사용한다.
새 자원·필드·스키마는 필요하지 않다. 서버·공용 v2 SDK·공용 v2 훅은 수정하지 않았다.
아래 80개 변경 소스의 직접 참조 123곳을 src·apps·scripts·packages에서 정적 import/export와 정적 dynamic import로 대조했다.
표 외 변경 파일은 ko.json, 위 신규 시험 2개, `src/app/[lang]/scm/__tests__/scm.ui.test.tsx`, 이 REPORT다. 기존 내보내기·props는 유지했다.
readAll의 boolean 반환은 계약이 허용한 변경이다. AlarmItemList·모바일 알림 화면은 기존처럼 결과를 무시하며, useAlarmCenter는 그대로 전달한다.

| 변경 소스 전체 | 호출부 파일:줄 |
|---|---|
| `src/app/[lang]/analytics/bi/components/BiContent.tsx` | `src/app/[lang]/analytics/bi/page.tsx:2` |
| `src/app/[lang]/board/notice/NoticeCard.tsx` | `src/app/[lang]/board/notice/components/NoticeBoardContent.tsx:7` |
| `src/app/[lang]/collaboration/assets/components/AsPartsDeductCard.tsx` | `src/app/[lang]/collaboration/assets/page.tsx:7` |
| `src/app/[lang]/collaboration/assets/components/ResignationMigrationCard.tsx` | `src/app/[lang]/collaboration/assets/page.tsx:6` |
| `src/app/[lang]/collaboration/assets/components/VehicleLimitCard.tsx` | `src/app/[lang]/collaboration/assets/page.tsx:5` |
| `src/app/[lang]/collaboration/components/CollaborationContent.tsx` | `src/app/[lang]/collaboration/__tests__/collaboration.ui.test.tsx:8`<br>`src/app/[lang]/collaboration/page.tsx:2` |
| `src/app/[lang]/finance/components/NetIncomeCard.tsx` | `src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx:10`<br>`src/app/[lang]/finance/components/FinanceClientWrapper.tsx:17` |
| `src/app/[lang]/hr/contracts/components/ContractPrintModal.tsx` | 정적 참조 없음 |
| `src/app/[lang]/hr/contracts/components/ContractsContent.tsx` | `src/components/hr/__tests__/hrContracts.ui.test.tsx:6`<br>`src/app/[lang]/hr/contracts/page.tsx:3` |
| `src/app/[lang]/hr/insurances/components/HrInsurancesContent.tsx` | `src/app/[lang]/hr/insurances/page.tsx:3` |
| `src/app/[lang]/hr/insurances/filing/BatchActions.tsx` | `src/app/[lang]/hr/insurances/filing/FilingBatchEditor.tsx:10` |
| `src/app/[lang]/hr/insurances/filing/CreateBatchDialog.tsx` | 정적 참조 없음 |
| `src/app/[lang]/hr/insurances/filing/FiledDialog.tsx` | 정적 참조 없음 |
| `src/app/[lang]/hr/insurances/filing/FilingSection.tsx` | 정적 참조 없음 |
| `src/app/[lang]/hr/insurances/filing/RrnEntryDialog.tsx` | 정적 참조 없음 |
| `src/app/[lang]/hr/mbo/components/MboContent.tsx` | `src/app/[lang]/hr/mbo/page.tsx:3`<br>`src/components/hr/__tests__/hrEvaluations.ui.test.tsx:7` |
| `src/app/[lang]/hr/recruiting/components/JobCreationModal.tsx` | 정적 참조 없음 |
| `src/app/[lang]/hr/recruiting/components/RecruitingContent.tsx` | `src/app/[lang]/hr/recruiting/page.tsx:3`<br>`src/components/hr/__tests__/hrRecruiting.ui.test.tsx:6` |
| `src/app/[lang]/hr/recruiting/components/SarExtractionModal.tsx` | 정적 참조 없음 |
| `src/app/[lang]/hr/recruiting/logs/components/RecruitingLogsContent.tsx` | `src/app/[lang]/hr/recruiting/logs/page.tsx:3`<br>`src/components/hr/__tests__/hrRecruiting.ui.test.tsx:7` |
| `src/app/[lang]/hr/withholding/page.tsx` | 정적 참조 없음 |
| `src/app/[lang]/hr/year-end/components/YearEndContent.tsx` | `src/app/[lang]/hr/year-end/page.tsx:3` |
| `src/app/[lang]/meetings/[meeting_id]/MeetingRoomContent.tsx` | `src/app/[lang]/meetings/__tests__/meetings.ui.test.tsx:8`<br>`src/app/[lang]/meetings/[meeting_id]/page.tsx:5` |
| `src/app/[lang]/orders/inbound/components/InboundContent.tsx` | `src/app/[lang]/orders/inbound/__tests__/inbound.ui.test.tsx:8`<br>`src/app/[lang]/orders/inbound/page.tsx:3` |
| `src/app/[lang]/orders/inbound/inspect/components/InboundInspectContent.tsx` | `src/app/[lang]/orders/inbound/inspect/__tests__/inspection.ui.test.tsx:7`<br>`src/app/[lang]/orders/inbound/inspect/page.tsx:3` |
| `src/app/[lang]/orders/inventory-audit/components/InventoryAuditContent.tsx` | `src/app/[lang]/orders/inventory-audit/__tests__/inventory-audit.ui.test.tsx:7`<br>`src/app/[lang]/orders/inventory-audit/page.tsx:2` |
| `src/app/[lang]/production/equipment/components/EquipmentContent.tsx` | `src/app/[lang]/production/__tests__/equipment.ui.test.tsx:7`<br>`src/app/[lang]/production/equipment/page.tsx:3` |
| `src/app/[lang]/production/equipment/components/MicroStopModal.tsx` | `src/app/[lang]/production/equipment/components/EquipmentContent.tsx:10` |
| `src/app/[lang]/production/qc/components/QcJudgmentModal.tsx` | 정적 참조 없음 |
| `src/app/[lang]/scm/components/ScmDashboardContent.tsx` | `src/app/[lang]/scm/__tests__/scmPagination.ui.test.tsx:7`<br>`src/app/[lang]/scm/__tests__/scm.ui.test.tsx:7`<br>`src/app/[lang]/scm/components/ScmFeed.tsx:8` |
| `src/app/[lang]/settings/billing/components/BillingSummaryCard.tsx` | `src/app/[lang]/settings/billing/components/tabs/SubscriptionModuleTab.tsx:9` |
| `src/app/[lang]/settings/billing/components/useBillingPaymentActions.ts` | `src/app/[lang]/billing/components/BillingSettingsContent.tsx:11`<br>`src/app/[lang]/settings/billing/components/useBillingPaymentActions.test.ts:4`<br>`src/app/[lang]/settings/billing/components/BillingPageContent.tsx:13`<br>`src/lib/billing/testing/billing.fix6.test.ts:6` |
| `src/app/[lang]/settings/compliance/components/ComplianceContent.tsx` | `src/app/[lang]/settings/compliance/page.tsx:3` |
| `src/components/AlarmCenter.tsx` | `src/components/sidebar/SidebarUserProfile.tsx:4`<br>`src/components/collaboration/__tests__/dashboardCalendarAlarm.ui.test.tsx:9`<br>`src/components/alarm-center/__tests__/alarmReadAll.ui.test.tsx:8` |
| `src/components/alarm-center/useNotificationInbox.ts` | `src/components/alarm-center/useAlarmCenter.ts:5`<br>`src/components/alarm-center/useAlarmCenter.scope.test.ts:5`<br>`src/app/[lang]/mobile/notifications/components/MobileNotificationsContent.tsx:8` |
| `src/components/collaboration/CollabDashboardSection.tsx` | `src/app/[lang]/collaboration/components/CollaborationContent.tsx:14` |
| `src/components/collaboration/MeetingsPanel.tsx` | `src/components/collaboration/CompanyCalendar.tsx:7` |
| `src/components/docs/DocLinkModal.tsx` | 정적 참조 없음 |
| `src/components/docs/DocList.tsx` | `src/components/docs/DocLibraryMain.tsx:7` |
| `src/components/docs/DocUploadModal.tsx` | 정적 참조 없음 |
| `src/components/finance/ExpenseCalendarGrid.tsx` | `src/components/finance/ExpenseCalendarTab.tsx:5` |
| `src/components/helpdesk/HelpdeskDetailModal.tsx` | `src/components/helpdesk/__tests__/helpdesk.ui.test.tsx:8`<br>`src/components/helpdesk/HelpdeskMain.tsx:11` |
| `src/components/helpdesk/HelpdeskIntakeModal.tsx` | `src/components/helpdesk/HelpdeskMain.tsx:10` |
| `src/components/helpdesk/HelpdeskMain.tsx` | `src/app/[lang]/collaboration/helpdesk/page.tsx:6` |
| `src/components/hr/BranchManagementModal.tsx` | `src/components/StaffManagement.tsx:6` |
| `src/components/hr/EducationComplianceWidget.tsx` | `src/components/hr/__tests__/hrEducation.ui.test.tsx:6`<br>`src/app/[lang]/hr/components/HrComplianceFrame.tsx:2` |
| `src/components/hr/HrPayrollFormModal.tsx` | 정적 참조 없음 |
| `src/components/hr/HrPayrollList.tsx` | `src/app/[lang]/hr/components/HrPayrollFrame.tsx:5` |
| `src/components/hr/HrPayrollTab.tsx` | 정적 참조 없음 |
| `src/components/hr/HrV2Overview.tsx` | `src/app/[lang]/hr/components/HrDashboardFrame.tsx:4` |
| `src/components/hr/LeavePolicyPanel.tsx` | `src/components/hr/HrLeaveTab.tsx:8` |
| `src/components/hr/LeaveSummaryCards.tsx` | `src/components/hr/HrLeaveTab.tsx:9` |
| `src/components/hr/compliance/LaborCalculators.tsx` | `src/app/[lang]/hr/components/HrComplianceFrame.tsx:4` |
| `src/components/hr/compliance/SeverancePanel.tsx` | `src/app/[lang]/hr/components/HrComplianceFrame.tsx:3` |
| `src/components/inventory/serials/SerialLedgerContent.tsx` | `src/app/[lang]/warehouse/serials/page.tsx:2`<br>`src/components/inventory/serials/__tests__/SerialLedgerContent.ui.test.tsx:7` |
| `src/components/production/forecast/ForecastContainer.tsx` | `src/app/[lang]/production/__tests__/forecast.ui.test.tsx:7`<br>`src/app/[lang]/production/forecast/page.tsx:3` |
| `src/components/projects/ProjectDetailView.tsx` | `src/components/projects/ProjectMain.tsx:8` |
| `src/components/projects/ProjectList.tsx` | `src/components/projects/ProjectMain.tsx:7` |
| `src/components/projects/ProjectMain.tsx` | `src/app/[lang]/collaboration/projects/page.tsx:6`<br>`src/components/projects/__tests__/projects.ui.test.tsx:8` |
| `src/components/projects/ProjectStatusModal.tsx` | `src/components/projects/ProjectMain.tsx:10` |
| `src/components/qms/modals/QmsSpecEditorModal.tsx` | `src/components/qms/QmsDashboardView.tsx:24` |
| `src/components/qms/tabs/QmsSpecsTab.tsx` | `src/components/qms/QmsDashboardView.tsx:21` |
| `src/components/rental/RentalBillingTab.tsx` | `src/app/[lang]/collaboration/rental/RentalClientPage.tsx:10` |
| `src/components/rental/RentalContractList.tsx` | `src/app/[lang]/collaboration/rental/RentalClientPage.tsx:7`<br>`src/components/rental/rentalComponents.test.ts:5` |
| `src/components/rental/RentalDetailModal.tsx` | `src/app/[lang]/collaboration/rental/RentalClientPage.tsx:9` |
| `src/components/trade/imports/ImportCostsAndLandedTab.tsx` | `src/components/trade/imports/ImportDetailView.tsx:8`<br>`src/app/[lang]/orders/imports/__tests__/landed-costs.ui.test.tsx:8` |
| `src/components/trade/imports/ImportCustomsTab.tsx` | `src/components/trade/imports/ImportDetailView.tsx:7` |
| `src/components/trade/imports/ImportShipmentList.tsx` | `src/components/trade/imports/importRender.test.ts:6`<br>`src/app/[lang]/orders/imports/page.tsx:7` |
| `src/components/trade/imports/ImportShipmentTab.tsx` | `src/components/trade/imports/ImportDetailView.tsx:6` |
| `src/components/trade/imports/ImportStatusBadge.tsx` | `src/components/trade/imports/ImportShipmentList.tsx:5`<br>`src/components/trade/imports/importRender.test.ts:5`<br>`src/components/trade/imports/ImportDetailHeader.tsx:3` |
| `src/components/trade/imports/ShipmentFields.tsx` | `src/components/trade/imports/ImportShipmentTab.tsx:7`<br>`src/components/trade/imports/ImportCreateModal.tsx:9` |
| `src/components/trade/tradeDocList.logic.ts` | `src/components/trade/useTradeUpload.ts:2`<br>`src/components/trade/useTradeDocPanels.ts:2`<br>`src/components/trade/useTradeDocList.ts:16`<br>`src/components/trade/useTradeDoc.ts:3`<br>`src/components/trade/useLcRegistry.ts:5`<br>`src/components/trade/TradeUpload.tsx:4`<br>`src/components/trade/TradeDocList.tsx:5`<br>`src/components/trade/tradeDocList.logic.test.ts:22`<br>`src/components/trade/TradeDocHeader.tsx:3`<br>`src/components/trade/tradeDocDetail.logic.ts:1`<br>`src/components/trade/lcRequests.ts:3`<br>`src/components/trade/LcList.tsx:4`<br>`src/app/[lang]/orders/trade-docs/[id]/page.tsx:9`<br>`src/app/[lang]/orders/trade-docs/page.tsx:8`<br>`src/app/[lang]/orders/trade-docs/lc/page.tsx:8` |
| `src/components/warehouse/AbcXyzPanel.tsx` | `src/components/warehouse/WarehouseDashboardContent.tsx:10` |
| `src/components/warehouse/MasterItemsPanel.tsx` | `src/components/warehouse/__tests__/masterItemsPicker.ui.test.tsx:9`<br>`src/components/warehouse/__tests__/MasterItemsPanel.ui.test.tsx:7`<br>`src/app/[lang]/warehouse/lists/master/components/MasterItemsContent.tsx:3` |
| `src/components/warehouse/StockBalancesPanel.tsx` | `src/components/warehouse/__tests__/StockPanels.ui.test.tsx:7`<br>`src/components/warehouse/WarehouseDetailView.tsx:14`<br>`src/components/warehouse/WarehouseDashboardContent.tsx:9`<br>`src/app/[lang]/warehouse/shorts/components/ShortsContent.tsx:6` |
| `src/components/warehouse/StockMovementsPanel.tsx` | `src/components/warehouse/__tests__/StockPanels.ui.test.tsx:8`<br>`src/components/warehouse/TransactionsContent.tsx:5`<br>`src/components/warehouse/BranchTransferContent.tsx:6` |
| `src/components/warehouse/clients/ClientsTable.tsx` | 정적 참조 없음 |
| `src/components/warehouse/clients/PartiesPanel.tsx` | `src/components/warehouse/__tests__/PartiesPanel.ui.test.tsx:7`<br>`src/components/warehouse/__tests__/masterItemsPicker.ui.test.tsx:10`<br>`src/components/warehouse/ClientsContent.tsx:4` |
| `src/components/warehouse/locations/LocationManagerModal.tsx` | `src/components/warehouse/__tests__/masterItemsPicker.ui.test.tsx:11`<br>`src/components/warehouse/__tests__/LocationManagerModal.ui.test.tsx:7`<br>`src/components/warehouse/WarehouseDetailView.tsx:13`<br>`src/components/inventory/WarehouseHeader.tsx:11` |
| `src/components/warehouse/valuation/MovingAverageValuation.tsx` | `src/components/warehouse/WarehouseDashboardContent.tsx:12` |

## 수정하지 않은 기존 사항

owns 파일에서 `@/lib/firebase|from 'firebase|apiFetch\\(|fetch('/api/`를 검색한 기존 경로는 다음과 같다. 이번 계약은 번역과 명시된 두 결함만 허용하므로 연동을 바꾸지 않았다.

| 파일 | 기존 호출 줄 |
|---|---|
| `src/app/[lang]/analytics/bi/components/BiContent.tsx` | 36, 81 |
| `src/app/[lang]/settings/billing/components/tabs/SubscriptionModuleTab.tsx` | 52 — 이 파일은 변경하지 않음 |
| `src/app/[lang]/settings/billing/components/useBillingPaymentActions.ts` | 108, 147, 169 |

공통 규칙이 import하는 `A:/lanes/.agents/rules/security.md`는 이 작업 공간에 없다. 해당 규칙 내용은 미확인이다.
PLAN.md 전체 YAML은 인용되지 않은 owns_source의 `i18n:` 때문에 파싱되지 않았다. owns 구간을 분리해 확인했으며 PLAN은 수정하지 않았다.
초기 산출물 보존, owns 일치, 기존 사전 값 불변, 변경 파일 전체 BOM 없음·대체 문자(U+FFFD) 없음, 금지된 검사 파일 diff 없음까지 확인했다.
ko.json 첫 3바이트는 `7b 0d 0a`이며 EF BB BF가 아니다. 한글 파일 변경은 편집 도구로 저장했다.
