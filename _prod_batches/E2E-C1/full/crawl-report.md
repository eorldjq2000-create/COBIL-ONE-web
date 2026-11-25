# 전 화면 크롤 결과

- 실행: 2026-11-25T22:19:43.797Z · 대상 131개 · 모드 collect

## 요약

| 항목 | 건수 |
|---|---|
| 차단 응답(403·409·410·5xx·API 404) | 129 |
| 빨간 토스트 | 109 |
| SaaS 잔재 화면 | 93 |
| 외부 요청(브라우저) | 0 |
| 외부 요청(서버) | 0 |
| 페이지 오류 | 1 |
| 이동 실패 | 0 |

## 차단 응답

| 화면 | 메서드 | 경로 | 상태 | 코드 |
|---|---|---|---|---|
| /analytics | GET | /api/v2/analytics/overview | 403 | MODULE_DISABLED |
| /analytics/bi | GET | /api/v2/analytics/products | 403 | MODULE_DISABLED |
| /analytics/bi | GET | /api/v2/analytics/abc | 403 | MODULE_DISABLED |
| /board/notice | GET | /api/v2/r/board-posts | 403 | MODULE_DISABLED |
| /board/notice | GET | /api/v2/r/employees | 403 | MODULE_DISABLED |
| /dashboard | GET | /api/v2/r/attendance-events | 403 | MODULE_DISABLED |
| /dashboard | GET | /api/v2/r/employees | 403 | MODULE_DISABLED |
| /dashboard | GET | /api/v2/r/leave-requests | 403 | MODULE_DISABLED |
| /dashboard | GET | /api/v2/r/warehouses | 403 | MODULE_DISABLED |
| /dashboard | GET | /api/v2/r/attendance-events | 403 | MODULE_DISABLED |
| /dashboard | GET | /api/v2/r/employees | 403 | MODULE_DISABLED |
| /dashboard | GET | /api/v2/r/branches | 404 | RESOURCE_NOT_FOUND |
| /dashboard | GET | /api/v2/ai/policy | 403 | MODULE_DISABLED |
| /dashboard/viewer | GET | /api/v2/r/downtime-events | 403 | MODULE_DISABLED |
| /ehs | GET | /api/v2/r/ehs-reviews | 403 | MODULE_DISABLED |
| /ehs | GET | /api/v2/r/ehs-incidents | 403 | MODULE_DISABLED |
| /ehs | GET | /api/v2/r/ehs-inspections | 403 | MODULE_DISABLED |
| /ehs | GET | /api/v2/r/ehs-risks | 403 | MODULE_DISABLED |
| /finance/analytics | GET | /api/v2/engines/valuation | 403 | MODULE_DISABLED |
| /finance/analytics | GET | /api/v2/r/stock-balances | 403 | MODULE_DISABLED |
| /finance/bank | GET | /api/v2/finance/bank-cards | 403 | MODULE_DISABLED |
| /finance/bank | GET | /api/v2/r/bank-accounts | 403 | MODULE_DISABLED |
| /finance/cards | GET | /api/finance/cards/codef/connection | 410 | DISABLED_IN_LOCAL_MODE |
| /finance/cards | GET | /api/v2/r/card-transactions | 403 | MODULE_DISABLED |
| /finance/journal-entries | GET | /api/v2/journal-entries | 403 | MODULE_DISABLED |
| /finance/journal-entries | GET | /api/v2/journal-entries | 403 | MODULE_DISABLED |
| /finance/vat | GET | /api/v2/r/vat-returns | 403 | MODULE_DISABLED |
| /finance/vat | GET | /api/v2/r/tax-invoices | 403 | MODULE_DISABLED |
| /hr | GET | /api/v2/r/employees | 403 | MODULE_DISABLED |
| /hr | GET | /api/v2/r/attendance-events | 403 | MODULE_DISABLED |
| /hr | GET | /api/v2/r/attendance-events | 403 | MODULE_DISABLED |
| /hr | GET | /api/v2/r/employees | 403 | MODULE_DISABLED |
| /hr | GET | /api/v2/r/leave-requests | 403 | MODULE_DISABLED |
| /hr/my-leave | GET | /api/v2/hr/me/leave-balance | 403 | MODULE_DISABLED |
| /hr/wbs-timesheet | GET | /api/v2/r/projects | 403 | MODULE_DISABLED |
| /hr/wbs-timesheet | GET | /api/v2/r/timesheets | 403 | MODULE_DISABLED |
| /hr/wbs-timesheet | GET | /api/v2/r/project-tasks | 403 | MODULE_DISABLED |
| /hr/wbs-timesheet | GET | /api/v2/r/employees | 403 | MODULE_DISABLED |
| /hr/withholding | GET | /api/v2/r/withholding-filings | 403 | MODULE_DISABLED |
| /hr?tab=attendance | GET | /api/v2/r/attendance-events | 403 | MODULE_DISABLED |
| /hr?tab=attendance | GET | /api/v2/r/employees | 403 | MODULE_DISABLED |
| /hr?tab=attendance | GET | /api/v2/r/leave-requests | 403 | MODULE_DISABLED |
| /hr?tab=attendance | GET | /api/v2/r/employees | 403 | MODULE_DISABLED |
| /hr?tab=attendance | GET | /api/v2/r/attendance-events | 403 | MODULE_DISABLED |
| /hr?tab=compliance | GET | /api/v2/r/attendance-events | 403 | MODULE_DISABLED |
| /hr?tab=compliance | GET | /api/v2/r/employees | 403 | MODULE_DISABLED |
| /hr?tab=compliance | GET | /api/v2/r/leave-requests | 403 | MODULE_DISABLED |
| /hr?tab=compliance | GET | /api/v2/r/attendance-events | 403 | MODULE_DISABLED |
| /hr?tab=compliance | GET | /api/v2/r/employees | 403 | MODULE_DISABLED |
| /hr?tab=leave | GET | /api/v2/r/employees | 403 | MODULE_DISABLED |
| /hr?tab=leave | GET | /api/v2/r/attendance-events | 403 | MODULE_DISABLED |
| /hr?tab=leave | GET | /api/v2/r/leave-requests | 403 | MODULE_DISABLED |
| /hr?tab=leave | GET | /api/v2/r/employees | 403 | MODULE_DISABLED |
| /hr?tab=leave | GET | /api/v2/r/attendance-events | 403 | MODULE_DISABLED |
| /hr?tab=payroll | GET | /api/v2/r/employees | 403 | MODULE_DISABLED |
| /hr?tab=payroll | GET | /api/v2/r/attendance-events | 403 | MODULE_DISABLED |
| /hr?tab=payroll | GET | /api/v2/r/leave-requests | 403 | MODULE_DISABLED |
| /hr?tab=payroll | GET | /api/v2/r/employees | 403 | MODULE_DISABLED |
| /hr?tab=payroll | GET | /api/v2/r/attendance-events | 403 | MODULE_DISABLED |
| /hr?tab=staff | GET | /api/v2/r/attendance-events | 403 | MODULE_DISABLED |
| /hr?tab=staff | GET | /api/v2/r/employees | 403 | MODULE_DISABLED |
| /hr?tab=staff | GET | /api/v2/r/leave-requests | 403 | MODULE_DISABLED |
| /hr?tab=staff | GET | /api/v2/r/employees | 403 | MODULE_DISABLED |
| /hr?tab=staff | GET | /api/v2/r/attendance-events | 403 | MODULE_DISABLED |
| /mobile/dashboard | GET | /api/v2/analytics/dashboard | 403 | MODULE_DISABLED |
| /mobile/dashboard | GET | /api/v2/hr/me/attendance | 403 | MODULE_DISABLED |
| /mobile/dashboard | GET | /api/v2/engines/approval/inbox | 403 | MODULE_DISABLED |
| /mobile/dashboard | GET | /api/companies/branches | 410 | DISABLED_IN_LOCAL_MODE |
| /orders/edi | GET | /api/v2/r/edi-documents | 403 | MODULE_DISABLED |
| /orders/edi | GET | /api/v2/r/edi-documents | 403 | MODULE_DISABLED |
| /orders/edi | GET | /api/v2/r/edi-partners | 403 | MODULE_DISABLED |
| /orders/estimates/new | GET | /api/v2/r/sales-quotations | 403 | MODULE_DISABLED |
| /orders/estimates/new | GET | /api/v2/r/parties | 403 | MODULE_DISABLED |
| /orders/estimates/new | GET | /api/v2/r/items | 403 | MODULE_DISABLED |
| /orders/estimates/new | GET | /api/v2/r/items | 403 | MODULE_DISABLED |
| /orders/estimates/new | GET | /api/v2/r/parties | 403 | MODULE_DISABLED |
| /orders/inventory-audit | GET | /api/v2/r/inventory-counts | 403 | MODULE_DISABLED |
| /orders/inventory-audit | GET | /api/v2/r/warehouses | 403 | MODULE_DISABLED |
| /orders/inventory-audit | GET | /api/v2/r/items | 403 | MODULE_DISABLED |
| /orders/inventory-audit | GET | /api/v2/r/stock-locations | 403 | MODULE_DISABLED |
| /orders/quotations | GET | /api/v2/r/items | 403 | MODULE_DISABLED |
| /orders/quotations | GET | /api/v2/r/parties | 403 | MODULE_DISABLED |
| /orders/quotations | GET | /api/v2/r/sales-quotations | 403 | MODULE_DISABLED |
| /orders/quotations | GET | /api/v2/r/items | 403 | MODULE_DISABLED |
| /orders/quotations | GET | /api/v2/r/parties | 403 | MODULE_DISABLED |
| /orders/sales-contracts | GET | /api/v2/r/sales-contracts | 403 | MODULE_DISABLED |
| /orders/sales-contracts | GET | /api/v2/r/parties | 403 | MODULE_DISABLED |
| /orders/shipments/new | GET | /api/v2/r/sales-orders | 403 | MODULE_DISABLED |
| /orders/shipments/new | GET | /api/v2/r/stock-locations | 403 | MODULE_DISABLED |
| /production/costing | GET | /api/v2/r/items | 403 | MODULE_DISABLED |
| /production/subcontract | GET | /api/v2/r/parties | 403 | MODULE_DISABLED |
| /production/subcontract | GET | /api/v2/r/subcontract-orders | 403 | MODULE_DISABLED |
| /production/subcontract | GET | /api/v2/r/parties | 403 | MODULE_DISABLED |
| /sales/samples | GET | /api/v2/r/sample-requests | 403 | MODULE_DISABLED |
| /service | GET | /api/v2/r/service-tickets | 403 | MODULE_DISABLED |
| /service | GET | /api/v2/r/service-tickets | 403 | MODULE_DISABLED |
| /settings/audit-logs | GET | /api/v2/r/branches | 404 | RESOURCE_NOT_FOUND |
| /settings/edi | GET | /api/v2/r/edi-partners | 403 | MODULE_DISABLED |
| /settings/edi | GET | /api/v2/r/parties | 403 | MODULE_DISABLED |
| /settings/edi | GET | /api/v2/r/warehouses | 403 | MODULE_DISABLED |
| /settings/support-access | GET | /api/v2/impersonation/sessions | 410 | DISABLED_IN_LOCAL_MODE |
| /staff | GET | /api/v2/r/employees | 403 | MODULE_DISABLED |
| /staff | GET | /api/v2/r/attendance-events | 403 | MODULE_DISABLED |
| /staff | GET | /api/v2/r/leave-requests | 403 | MODULE_DISABLED |
| /staff | GET | /api/v2/r/attendance-events | 403 | MODULE_DISABLED |
| /staff | GET | /api/v2/r/employees | 403 | MODULE_DISABLED |
| /warehouse | GET | /api/v2/r/stock-balances | 403 | MODULE_DISABLED |
| /warehouse | GET | /api/v2/r/stock-locations | 403 | MODULE_DISABLED |
| /warehouse | GET | /api/v2/r/inventory-valuation-layers | 403 | MODULE_DISABLED |
| /warehouse | GET | /api/v2/r/items | 403 | MODULE_DISABLED |
| /warehouse | GET | /api/v2/r/abc-xyz-analyses | 403 | MODULE_DISABLED |
| /warehouse | GET | /api/v2/r/items | 403 | MODULE_DISABLED |
| /warehouse | GET | /api/v2/r/warehouses | 403 | MODULE_DISABLED |
| /warehouse | GET | /api/v2/r/warehouses | 403 | MODULE_DISABLED |
| /warehouse | GET | /api/v2/r/items | 403 | MODULE_DISABLED |
| /warehouse/lists/master | GET | /api/v2/r/uoms | 403 | MODULE_DISABLED |
| /warehouse/lists/master | GET | /api/v2/r/items | 403 | MODULE_DISABLED |
| /warehouse/serials | GET | /api/v2/r/items | 403 | MODULE_DISABLED |
| /warehouse/serials | GET | /api/v2/r/inventory-lots | 403 | MODULE_DISABLED |
| /warehouse/serials | GET | /api/v2/r/inventory-serials | 403 | MODULE_DISABLED |
| /warehouse/shorts | GET | /api/v2/r/warehouses | 403 | MODULE_DISABLED |
| /warehouse/shorts | GET | /api/v2/r/items | 403 | MODULE_DISABLED |
| /warehouse/shorts | GET | /api/v2/r/stock-balances | 403 | MODULE_DISABLED |
| /warehouse/shorts | GET | /api/v2/r/stock-locations | 403 | MODULE_DISABLED |
| /warehouse/transactions | GET | /api/v2/r/stock-movements | 403 | MODULE_DISABLED |
| /warehouse/transactions | GET | /api/v2/r/items | 403 | MODULE_DISABLED |
| /warehouse/transactions | GET | /api/v2/r/stock-locations | 403 | MODULE_DISABLED |
| /warehouse/transactions | GET | /api/v2/r/items | 403 | MODULE_DISABLED |
| /warehouse/transactions | GET | /api/v2/r/stock-locations | 403 | MODULE_DISABLED |

## 빨간 토스트

| 화면 | 문구 |
|---|---|
| /board/notice | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /board/notice | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /dashboard | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /dashboard | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /dashboard | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /dashboard | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /dashboard | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /dashboard | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /dashboard/viewer | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /dashboard/viewer | 데이터를 불러오지 못했습니다 |
| /hr | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr/my-leave | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr/wbs-timesheet | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr/wbs-timesheet | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr/wbs-timesheet | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr/wbs-timesheet | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr/withholding | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr?tab=attendance | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr?tab=attendance | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr?tab=attendance | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr?tab=attendance | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr?tab=attendance | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr?tab=compliance | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr?tab=compliance | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr?tab=compliance | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr?tab=compliance | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr?tab=compliance | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr?tab=leave | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr?tab=leave | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr?tab=leave | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr?tab=leave | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr?tab=leave | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr?tab=payroll | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr?tab=payroll | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr?tab=payroll | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr?tab=payroll | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr?tab=payroll | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr?tab=staff | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr?tab=staff | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr?tab=staff | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr?tab=staff | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /hr?tab=staff | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /mobile/dashboard | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /mobile/dashboard | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /mobile/dashboard | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /orders/edi | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /orders/estimates/new | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /orders/estimates/new | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /orders/estimates/new | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /orders/estimates/new | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /orders/estimates/new | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /orders/inventory-audit | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /orders/inventory-audit | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /orders/inventory-audit | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /orders/inventory-audit | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /orders/quotations | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /orders/quotations | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /orders/quotations | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /orders/quotations | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /orders/quotations | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /orders/sales-contracts | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /orders/sales-contracts | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /orders/shipments/new | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /orders/shipments/new | 수주 대장 목록을 불러오지 못했습니다. |
| /orders/shipments/new | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /orders/shipments/new | 창고 목록을 불러오지 못했습니다. |
| /production/costing | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /production/subcontract | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /production/subcontract | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /production/subcontract | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /sales/samples | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /settings/audit-logs | 지점 목록을 불러오지 못했습니다. |
| /settings/edi | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /settings/edi | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /settings/edi | 거래처 조회에 실패했습니다. |
| /settings/edi | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /settings/edi | 거래처 조회에 실패했습니다. |
| /staff | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /staff | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /staff | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /staff | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /staff | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /warehouse | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /warehouse | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /warehouse | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /warehouse | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /warehouse | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /warehouse | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /warehouse | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /warehouse | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /warehouse | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /warehouse/lists/master | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /warehouse/lists/master | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /warehouse/serials | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /warehouse/serials | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /warehouse/serials | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /warehouse/shorts | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /warehouse/shorts | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /warehouse/shorts | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /warehouse/shorts | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /warehouse/transactions | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /warehouse/transactions | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /warehouse/transactions | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /warehouse/transactions | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |
| /warehouse/transactions | 이 기능은 사용 중인 모듈에 포함되어 있지 않아요.모듈 보기 |

## SaaS 잔재

| 화면 | 문구 | 결제 링크 수 |
|---|---|---|
| /ai-governance |  | 1 |
| /approval |  | 1 |
| /approval/enterprise |  | 1 |
| /billing | 구독, 무료 체험 | 0 |
| /billing/fail | 구독, 요금제 | 0 |
| /billing/success | 구독 | 0 |
| /collaboration |  | 1 |
| /collaboration/assets |  | 1 |
| /collaboration/documents |  | 1 |
| /collaboration/helpdesk |  | 1 |
| /collaboration/projects |  | 1 |
| /collaboration/rental |  | 1 |
| /collaboration?tab=branches |  | 1 |
| /collaboration?tab=calendar |  | 1 |
| /collaboration?tab=tasks |  | 1 |
| /dashboard/security |  | 1 |
| /finance |  | 1 |
| /finance/aging |  | 1 |
| /finance/analytics |  | 1 |
| /finance/bank |  | 1 |
| /finance/budget |  | 1 |
| /finance/cards |  | 1 |
| /finance/expenses |  | 1 |
| /finance/fixed-assets |  | 1 |
| /finance/general-ledger |  | 1 |
| /finance/general-ledger?tab=statements |  | 1 |
| /finance/journal-entries |  | 1 |
| /finance/tax-finance |  | 1 |
| /finance/treasury |  | 1 |
| /finance/vat |  | 1 |
| /finance/year-close |  | 1 |
| /hr |  | 1 |
| /hr/contracts |  | 1 |
| /hr/evaluation |  | 1 |
| /hr/insurances |  | 1 |
| /hr/mbo |  | 1 |
| /hr/recruiting |  | 1 |
| /hr/recruiting/logs |  | 1 |
| /hr/year-end |  | 1 |
| /hr?tab=attendance |  | 1 |
| /hr?tab=compliance |  | 1 |
| /hr?tab=leave |  | 1 |
| /hr?tab=payroll |  | 1 |
| /hr?tab=staff |  | 1 |
| /meetings |  | 1 |
| /mobile/approval |  | 1 |
| /mobile/search | 구독, 결제 수단 | 0 |
| /orders |  | 1 |
| /orders/approvals |  | 1 |
| /orders/estimates |  | 1 |
| /orders/imports |  | 1 |
| /orders/inbound |  | 1 |
| /orders/inbound/inspect |  | 1 |
| /orders/purchase-orders |  | 1 |
| /orders/quality-claims |  | 1 |
| /orders/request |  | 1 |
| /orders/returns |  | 1 |
| /orders/sales-orders |  | 1 |
| /orders/shipments |  | 1 |
| /orders/trade-docs |  | 1 |
| /orders/trade-docs/lc |  | 1 |
| /production |  | 1 |
| /production/bom |  | 1 |
| /production/crp |  | 1 |
| /production/equipment |  | 1 |
| /production/forecast |  | 1 |
| /production/mps |  | 1 |
| /production/mrp |  | 1 |
| /production/qc |  | 1 |
| /production/qc/certifications |  | 1 |
| /production/routing |  | 1 |
| /production/shadow-tracker |  | 1 |
| /production/shifts |  | 1 |
| /production?tab=orders |  | 1 |
| /sales |  | 1 |
| /sales?tab=approvals |  | 1 |
| /sales?tab=collections |  | 1 |
| /sales?tab=crm |  | 1 |
| /sales?tab=orders |  | 1 |
| /sales?tab=portal |  | 1 |
| /sales?tab=pricing |  | 1 |
| /sales?tab=shipment |  | 1 |
| /scm |  | 1 |
| /scm?tab=pipeline |  | 1 |
| /scm?tab=trade |  | 1 |
| /settings | 구독, 요금제, 업그레이드 | 0 |
| /settings/billing | 구독 | 0 |
| /settings/billing/history | 구독 | 0 |
| /settings/compliance |  | 1 |
| /settings/compliance/worm |  | 1 |
| /staff |  | 1 |
| /warehouse/branch-transfer |  | 1 |
| /warehouse/clients |  | 1 |

## 외부 요청(브라우저)

- 없음

## 외부 요청(서버)

- 없음

## 페이지 오류

| 화면 | 메시지 |
|---|---|
| /board/notice | Minified React error #418; visit https://react.dev/errors/418?args[]=HTML&args[]= for the full message or use the non-minified dev environment for full errors and additional helpful warnings. |

## 이동 실패

- 없음

## 화면별

| 대상 | 최종 경로 | 응답 | 본문 글자 수 | 빈 화면 후보 | 차단 응답 수 |
|---|---|---|---|---|---|
| /ai-governance | /ko/ai-governance | 200 | 56 | 아니오 | 0 |
| /analytics | /ko/analytics | 200 | 73 | 아니오 | 1 |
| /analytics/bi | /ko/analytics/bi | 200 | 200 | 아니오 | 2 |
| /approval | /ko/approval | 200 | 51 | 아니오 | 0 |
| /approval/enterprise | /ko/approval/enterprise | 200 | 51 | 아니오 | 0 |
| /billing | /ko/billing | 200 | 1627 | 아니오 | 0 |
| /billing/fail | /ko/billing/fail | 200 | 52 | 아니오 | 0 |
| /billing/success | /ko/billing/success | 200 | 38 | 아니오 | 0 |
| /board/notice | /ko/board/notice | 200 | 54 | 아니오 | 2 |
| /collaboration | /ko/collaboration | 200 | 74 | 아니오 | 0 |
| /collaboration/assets | /ko/collaboration/assets | 200 | 56 | 아니오 | 0 |
| /collaboration/documents | /ko/collaboration/documents | 200 | 74 | 아니오 | 0 |
| /collaboration/helpdesk | /ko/collaboration/helpdesk | 200 | 74 | 아니오 | 0 |
| /collaboration/projects | /ko/collaboration/projects | 200 | 74 | 아니오 | 0 |
| /collaboration/rental | /ko/collaboration/rental | 200 | 56 | 아니오 | 0 |
| /collaboration?tab=branches | /ko/collaboration?tab=branches | 200 | 74 | 아니오 | 0 |
| /collaboration?tab=calendar | /ko/collaboration?tab=calendar | 200 | 74 | 아니오 | 0 |
| /collaboration?tab=tasks | /ko/collaboration?tab=tasks | 200 | 74 | 아니오 | 0 |
| /dashboard | /ko/dashboard | 200 | 427 | 아니오 | 8 |
| /dashboard/security | /ko/dashboard/security | 200 | 74 | 아니오 | 0 |
| /dashboard/viewer | /ko/dashboard/viewer | 200 | 302 | 아니오 | 1 |
| /ehs | /ko/ehs | 200 | 277 | 아니오 | 4 |
| /finance | /ko/finance | 200 | 56 | 아니오 | 0 |
| /finance/aging | /ko/finance/aging | 200 | 56 | 아니오 | 0 |
| /finance/analytics | /ko/finance/analytics | 200 | 56 | 아니오 | 2 |
| /finance/bank | /ko/finance/bank | 200 | 56 | 아니오 | 2 |
| /finance/budget | /ko/finance/budget | 200 | 56 | 아니오 | 0 |
| /finance/cards | /ko/finance/cards | 200 | 56 | 아니오 | 2 |
| /finance/expenses | /ko/finance/expenses | 200 | 56 | 아니오 | 0 |
| /finance/fixed-assets | /ko/finance/fixed-assets | 200 | 56 | 아니오 | 0 |
| /finance/general-ledger | /ko/finance/general-ledger | 200 | 56 | 아니오 | 0 |
| /finance/general-ledger?tab=statements | /ko/finance/general-ledger?tab=statements | 200 | 56 | 아니오 | 0 |
| /finance/journal-entries | /ko/finance/journal-entries | 200 | 56 | 아니오 | 2 |
| /finance/tax-finance | /ko/finance/tax-finance | 200 | 56 | 아니오 | 0 |
| /finance/treasury | /ko/finance/treasury | 200 | 56 | 아니오 | 0 |
| /finance/vat | /ko/finance/vat | 200 | 56 | 아니오 | 2 |
| /finance/year-close | /ko/finance/year-close | 200 | 56 | 아니오 | 0 |
| /hr | /ko/hr | 200 | 61 | 아니오 | 5 |
| /hr/contracts | /ko/hr/contracts | 200 | 61 | 아니오 | 0 |
| /hr/evaluation | /ko/hr/evaluation | 200 | 61 | 아니오 | 0 |
| /hr/insurances | /ko/hr/insurances | 200 | 61 | 아니오 | 0 |
| /hr/mbo | /ko/hr/mbo | 200 | 61 | 아니오 | 0 |
| /hr/my-leave | /ko/hr/my-leave | 200 | 57 | 아니오 | 1 |
| /hr/recruiting | /ko/hr/recruiting | 200 | 61 | 아니오 | 0 |
| /hr/recruiting/logs | /ko/hr/recruiting/logs | 200 | 61 | 아니오 | 0 |
| /hr/wbs-timesheet | /ko/hr/wbs-timesheet | 200 | 90 | 아니오 | 4 |
| /hr/withholding | /ko/hr/withholding | 200 | 125 | 아니오 | 1 |
| /hr/year-end | /ko/hr/year-end | 200 | 61 | 아니오 | 0 |
| /hr?tab=attendance | /ko/hr?tab=attendance | 200 | 61 | 아니오 | 5 |
| /hr?tab=compliance | /ko/hr?tab=compliance | 200 | 61 | 아니오 | 5 |
| /hr?tab=leave | /ko/hr?tab=leave | 200 | 61 | 아니오 | 5 |
| /hr?tab=payroll | /ko/hr?tab=payroll | 200 | 61 | 아니오 | 5 |
| /hr?tab=staff | /ko/hr?tab=staff | 200 | 61 | 아니오 | 5 |
| /local-tools | /ko/local-tools | 200 | 234 | 아니오 | 0 |
| /manual | /ko/manual | 200 | 252 | 아니오 | 0 |
| /meetings | /ko/collaboration?tab=calendar | 200 | 74 | 아니오 | 0 |
| /mobile/approval | /ko/mobile/approval | 200 | 62 | 아니오 | 0 |
| /mobile/dashboard | /ko/mobile/dashboard | 200 | 243 | 아니오 | 4 |
| /mobile/notifications | /ko/mobile/notifications | 200 | 89 | 아니오 | 0 |
| /mobile/search | /ko/mobile/search | 200 | 1802 | 아니오 | 0 |
| /mobile/settings | /ko/mobile/settings | 200 | 319 | 아니오 | 0 |
| /orders | /ko/orders | 200 | 55 | 아니오 | 0 |
| /orders/approvals | /ko/approval | 200 | 51 | 아니오 | 0 |
| /orders/edi | /ko/orders/edi | 200 | 96 | 아니오 | 3 |
| /orders/estimates | /ko/orders/estimates | 200 | 55 | 아니오 | 0 |
| /orders/estimates/new | /ko/orders/estimates/new | 200 | 27 | 아니오 | 5 |
| /orders/imports | /ko/orders/imports | 200 | 55 | 아니오 | 0 |
| /orders/inbound | /ko/orders/inbound | 200 | 55 | 아니오 | 0 |
| /orders/inbound/inspect | /ko/orders/inbound/inspect | 200 | 55 | 아니오 | 0 |
| /orders/inventory-audit | /ko/orders/inventory-audit | 200 | 113 | 아니오 | 4 |
| /orders/purchase-orders | /ko/orders/purchase-orders | 200 | 55 | 아니오 | 0 |
| /orders/quality-claims | /ko/orders/quality-claims | 200 | 46 | 아니오 | 0 |
| /orders/quotations | /ko/orders/quotations | 200 | 73 | 아니오 | 5 |
| /orders/request | /ko/orders/request | 200 | 55 | 아니오 | 0 |
| /orders/returns | /ko/orders/returns | 200 | 55 | 아니오 | 0 |
| /orders/sales-contracts | /ko/orders/sales-contracts | 200 | 95 | 아니오 | 2 |
| /orders/sales-orders | /ko/orders/sales-orders | 200 | 55 | 아니오 | 0 |
| /orders/shipments | /ko/orders/shipments | 200 | 55 | 아니오 | 0 |
| /orders/shipments/new | /ko/orders/shipments/new | 200 | 241 | 아니오 | 2 |
| /orders/trade-docs | /ko/orders/trade-docs | 200 | 55 | 아니오 | 0 |
| /orders/trade-docs/lc | /ko/orders/trade-docs/lc | 200 | 55 | 아니오 | 0 |
| /production | /ko/production | 200 | 58 | 아니오 | 0 |
| /production/bom | /ko/production/bom | 200 | 58 | 아니오 | 0 |
| /production/costing | /ko/production/costing | 200 | 213 | 아니오 | 1 |
| /production/crp | /ko/production/crp | 200 | 58 | 아니오 | 0 |
| /production/equipment | /ko/production/equipment | 200 | 58 | 아니오 | 0 |
| /production/forecast | /ko/production/forecast | 200 | 58 | 아니오 | 0 |
| /production/mps | /ko/production/mps | 200 | 58 | 아니오 | 0 |
| /production/mrp | /ko/production/mrp | 200 | 58 | 아니오 | 0 |
| /production/qc | /ko/production/qc | 200 | 46 | 아니오 | 0 |
| /production/qc/certifications | /ko/production/qc/certifications | 200 | 46 | 아니오 | 0 |
| /production/routing | /ko/production/routing | 200 | 58 | 아니오 | 0 |
| /production/shadow-tracker | /ko/production/shadow-tracker | 200 | 58 | 아니오 | 0 |
| /production/shifts | /ko/production/shifts | 200 | 58 | 아니오 | 0 |
| /production/subcontract | /ko/production/subcontract | 200 | 105 | 아니오 | 3 |
| /production?tab=orders | /ko/production?tab=orders | 200 | 58 | 아니오 | 0 |
| /sales | /ko/sales | 200 | 55 | 아니오 | 0 |
| /sales/samples | /ko/sales/samples | 200 | 116 | 아니오 | 1 |
| /sales?tab=approvals | /ko/sales?tab=approvals | 200 | 55 | 아니오 | 0 |
| /sales?tab=collections | /ko/sales?tab=collections | 200 | 55 | 아니오 | 0 |
| /sales?tab=crm | /ko/sales?tab=crm | 200 | 55 | 아니오 | 0 |
| /sales?tab=orders | /ko/sales?tab=orders | 200 | 55 | 아니오 | 0 |
| /sales?tab=portal | /ko/sales?tab=portal | 200 | 55 | 아니오 | 0 |
| /sales?tab=pricing | /ko/sales?tab=pricing | 200 | 55 | 아니오 | 0 |
| /sales?tab=shipment | /ko/sales?tab=shipment | 200 | 55 | 아니오 | 0 |
| /scm | /ko/scm | 200 | 62 | 아니오 | 0 |
| /scm?tab=pipeline | /ko/scm?tab=pipeline | 200 | 62 | 아니오 | 0 |
| /scm?tab=trade | /ko/scm?tab=trade | 200 | 62 | 아니오 | 0 |
| /service | /ko/service | 200 | 131 | 아니오 | 2 |
| /settings | /ko/settings | 200 | 1367 | 아니오 | 0 |
| /settings/access-logs | /ko/settings/access-logs | 200 | 55 | 아니오 | 0 |
| /settings/audit-logs | /ko/settings/audit-logs | 200 | 1002 | 아니오 | 1 |
| /settings/backups | /ko/settings/backups | 200 | 187 | 아니오 | 0 |
| /settings/billing | /ko/settings/billing | 200 | 63 | 아니오 | 0 |
| /settings/billing/history | /ko/settings/billing/history | 200 | 116 | 아니오 | 0 |
| /settings/compliance | /ko/settings/compliance | 200 | 74 | 아니오 | 0 |
| /settings/compliance/worm | /ko/settings/compliance/worm | 200 | 61 | 아니오 | 0 |
| /settings/edi | /ko/settings/edi | 200 | 118 | 아니오 | 3 |
| /settings/privacy-requests | /ko/settings/privacy-requests | 200 | 88 | 아니오 | 0 |
| /settings/support-access | /ko/settings/support-access | 200 | 258 | 아니오 | 1 |
| /settings/sync-center | /ko/settings/sync-center | 200 | 97 | 아니오 | 0 |
| /staff | /ko/hr?tab=staff | 200 | 61 | 아니오 | 5 |
| /support | /ko/support | 200 | 72 | 아니오 | 0 |
| /system-notices | /ko/system-notices | 200 | 77 | 아니오 | 0 |
| /warehouse | /ko/warehouse | 200 | 293 | 아니오 | 9 |
| /warehouse/branch-transfer | /ko/warehouse/branch-transfer | 200 | 74 | 아니오 | 0 |
| /warehouse/clients | /ko/warehouse/clients | 200 | 74 | 아니오 | 0 |
| /warehouse/lists/master | /ko/warehouse/lists/master | 200 | 93 | 아니오 | 2 |
| /warehouse/serials | /ko/warehouse/serials | 200 | 83 | 아니오 | 3 |
| /warehouse/shorts | /ko/warehouse/shorts | 200 | 123 | 아니오 | 4 |
| /warehouse/transactions | /ko/warehouse/transactions | 200 | 97 | 아니오 | 5 |

## 사이드바 항목

| 경로 | 이름 |
|---|---|
| /dashboard | 메인 대시보드 |
| /mobile/dashboard | 홈 |
| /mobile/search | 검색 |
| /mobile/notifications | 알림 |
| /mobile/settings | 설정 |

## 사이드바에 안 보인 메뉴

- /approval
- /approval/enterprise
- /board/notice
- /collaboration
- /collaboration/documents
- /collaboration/helpdesk
- /collaboration/projects
- /collaboration/rental
- /collaboration?tab=branches
- /collaboration?tab=calendar
- /collaboration?tab=tasks
- /ehs
- /finance
- /finance/aging
- /finance/bank
- /finance/budget
- /finance/cards
- /finance/expenses
- /finance/fixed-assets
- /finance/general-ledger
- /finance/general-ledger?tab=statements
- /finance/journal-entries
- /finance/tax-finance
- /finance/treasury
- /finance/vat
- /finance/year-close
- /hr
- /hr/contracts
- /hr/evaluation
- /hr/insurances
- /hr/mbo
- /hr/my-leave
- /hr/recruiting
- /hr/recruiting/logs
- /hr/wbs-timesheet
- /hr/withholding
- /hr/year-end
- /hr?tab=attendance
- /hr?tab=compliance
- /hr?tab=leave
- /hr?tab=payroll
- /hr?tab=staff
- /orders/edi
- /orders/estimates
- /orders/imports
- /orders/inbound
- /orders/inventory-audit
- /orders/purchase-orders
- /orders/quality-claims
- /orders/quotations
- /orders/request
- /orders/returns
- /orders/sales-contracts
- /orders/sales-orders
- /orders/shipments
- /orders/trade-docs
- /orders/trade-docs/lc
- /production
- /production/bom
- /production/costing
- /production/crp
- /production/equipment
- /production/forecast
- /production/mps
- /production/mrp
- /production/qc
- /production/qc/certifications
- /production/routing
- /production/shadow-tracker
- /production/shifts
- /production/subcontract
- /production?tab=orders
- /sales
- /sales/samples
- /sales?tab=approvals
- /sales?tab=collections
- /sales?tab=crm
- /sales?tab=orders
- /sales?tab=portal
- /sales?tab=pricing
- /sales?tab=shipment
- /scm
- /scm?tab=pipeline
- /scm?tab=trade
- /service
- /warehouse
- /warehouse/branch-transfer
- /warehouse/clients
- /warehouse/lists/master
- /warehouse/serials
- /warehouse/shorts
- /warehouse/transactions

## 라이선스 서버 호출

| 메서드 | 경로 |
|---|---|
| POST | /api/v1/license/activate |

## 시드 상태

```json
{
  "grantAllTrigger": 0,
  "companyId": "01a214cb-0f14-7f24-8a5e-0c47d4a769ad",
  "modules": []
}
```