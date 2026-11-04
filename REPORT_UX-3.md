# REPORT_UX-3

## ① 수정 파일과 owns 대조
- **고친 파일 (33개)**:
  - `src/app/[lang]/orders/shipments/components/ShipmentScanInspectModal.tsx`
  - `src/components/SCM/edi/AsnPreviewModal.tsx`
  - `src/components/SCM/edi/EdiItemMapImport.tsx`
  - `src/components/SCM/edi/EdiItemMapTab.tsx`
  - `src/components/common/VirtualDataTable.tsx`
  - `src/components/common/grid/ExcelPreviewUndoModal.tsx`
  - `src/components/finance/AnalyticsChartContent.tsx`
  - `src/components/finance/budget/BudgetEntriesPanel.tsx`
  - `src/components/finance/journal/DiffViewerModal.tsx`
  - `src/components/finance/journal/EditDraftJournalModal.tsx`
  - `src/components/finance/statements/BalanceSheetTable.tsx`
  - `src/components/finance/statements/IncomeStatementTable.tsx`
  - `src/components/hr/LeavePolicyPanel.tsx`
  - `src/components/hr/PayStubAttendanceTable.tsx`
  - `src/components/hr/PayStubCalculationTable.tsx`
  - `src/components/hr/PayStubDetailTable.tsx`
  - `src/components/hr/payroll/PayrollBranchSection.tsx`
  - `src/components/inventory/import/ImportPreviewTable.tsx`
  - `src/components/inventory/item-table/ItemDesktopTable.tsx`
  - `src/components/inventory/item-table/ItemHistoryModal.tsx`
  - `src/components/qms/tabs/QmsCapasTab.tsx`
  - `src/components/qms/tabs/QmsHoldsTab.tsx`
  - `src/components/qms/tabs/QmsInspectionsTab.tsx`
  - `src/components/qms/tabs/QmsNcrsTab.tsx`
  - `src/components/sales/SalesOrderImportPanel.tsx`
  - `src/components/sales/frames/crm/CrmCustomersTab.tsx`
  - `src/components/sales/frames/crm/CrmLeadsTab.tsx`
  - `src/components/sales/frames/sub/OrderListItemAccordion.tsx`
  - `src/components/settings/parcel/CarrierContractTable.tsx`
  - `src/components/staff/EffectivePermissionModal.tsx`
  - `src/components/staff/invites/StaffInviteList.tsx`
  - `src/components/staff/invites/StaffInvitePreview.tsx`
  - `src/components/staff/invites/StaffInviteResult.tsx`

- **부모가 이미 감싸서 제외 (0개)**:
  - (해당 사항 없음 - 모든 후보 컴포넌트의 부모 구조 점검 결과 독립 모달 및 패널임)

- **인쇄용이라 제외 (8개)**:
  - `src/app/[lang]/hr/contracts/components/ContractPrintModal.tsx`
  - `src/app/[lang]/hr/year-end/components/ReceiptView.tsx`
  - `src/app/[lang]/orders/quotations/components/QuotationPrintModal.tsx`
  - `src/app/[lang]/orders/shipments/components/DeliveryNoteModal.tsx`
  - `src/app/[lang]/production/qc/components/QcCoaModal.tsx`
  - `src/components/QuotationTemplate.tsx`
  - `src/components/production/orders/WorkOrderPrintModal.tsx`
  - `src/components/sales/contracts/SalesContractPrint.tsx`

- 소유권(owns) 검토: `src/components/**`, `src/app/[lang]/**`, `REPORT_UX-3.md` 범위 내에서만 수정됨.

## ② verify 출력 요약
- `node scripts/harness/line-guard.mjs`:
  ```
  [Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
  [Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
  ```
- `npx.cmd eslint --ext .ts,.tsx --max-warnings 0 <modified files>`:
  - Exit code `0` (경고 및 에러 0건 통과).

## ③ 못 한 것
- 없음 (완료).

## ④ 발견했으나 안 고친 것
- 없음.
