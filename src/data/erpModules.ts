import { Package, FolderTree, CreditCard, Calculator, Users, FileCheck } from 'lucide-react'

export function getErpModules(t: any, hasModule: (id: string) => boolean) {
  return [
    {
      key: "warehouse",
      permissionKey: "canViewWarehouse",
      label: t('mod.warehouse'),
      icon: Package,
      enabled: true,
      groups: [
        {
          key: "w-group-1",
          label: t('group.warehouse.inventory') || "재고 & 관제",
          items: [
            { key: "dashboard", href: "/dashboard?tab=inventory", label: t('sub.warehouse.dashboard') },
            { key: "listsMaster", href: "/warehouse/lists/master", label: t('sub.warehouse.listsMaster') || t('wh.listsMaster') || '전체 재고 목록' },
            { key: "shorts", href: "/warehouse/shorts", label: t('sub.warehouse.shorts') || t('wh.shorts') || '재고 부족 리포트' }
          ]
        },
        {
          key: "w-group-2",
          label: t('group.warehouse.operation') || "입출고 & 지점관리",
          items: [
            { key: "transactions", href: "/warehouse/transactions", label: t('sub.warehouse.transactions') },
            { key: "transfer", href: "/warehouse/branch-transfer", label: t('sub.warehouse.transfer') },
            { key: "clients", href: "/warehouse/clients", label: t('sub.warehouse.clients') }
          ]
        }
      ]
    },
    {
      key: "scm",
      permissionKey: "canViewLogistics",
      label: t('mod.scm'),
      icon: Package,
      enabled: hasModule("scm"),
      groups: [
        {
          key: "scm-group-1",
          label: t('group.scm.orders') || "수발주 & 영업",
          items: [
            { key: "purchase-orders", href: "/orders/purchase-orders", label: t('sub.scm.purchase') || t('mod.purchase') || '발주/매입 관리' },
            { key: "sales-orders", href: "/orders/sales-orders", label: t('sub.scm.sales_orders') || '수주/매출 관리' },
            { key: "estimates", href: "/orders/estimates", label: t('sub.scm.estimates') }
          ]
        },
        {
          key: "scm-group-2",
          label: t('group.scm.logistics') || "물류 & 입출고",
          items: [
            { key: "dashboard", href: "/scm", label: t('sub.scm.dashboard') },
            { key: "inbound", href: "/orders/inbound", label: t('sub.scm.inbound') },
            { key: "shipments", href: "/orders/shipments", label: t('sub.scm.shipments') },
            { key: "pipeline", href: "/scm?tab=pipeline", label: t('sub.scm.pipeline') || '통합 물류 파이프라인' }
          ]
        },
        {
          key: "scm-group-3",
          label: t('group.scm.quality') || "재고 & 품질/무역",
          items: [
            { key: "inventory-audit", href: "/orders/inventory-audit", label: t('sub.scm.audit') },
            { key: "returns", href: "/orders/returns", label: t('sub.scm.returns') },
            { key: "quality-claims", href: "/orders/quality-claims", label: t('sub.scm.claims') || '품질 하자 클레임' },
            { key: "trade", href: "/scm?tab=trade", label: t('widget.trade.title') || '무역 / L/C 신용장' }
          ]
        }
      ]
    },
    {
      key: "production",
      permissionKey: "canViewProduction",
      label: t('mod.production'),
      icon: FolderTree,
      enabled: hasModule("production"),
      groups: [
        {
          key: "prod-group-1",
          label: t('group.production.plan') || "생산 계획 & BOM",
          items: [
            { key: "dashboard", href: "/production", label: t('sub.production.dashboard') },
            { key: "mps", href: "/production/mps", label: t('sub.production.mps') || '기준 생산 계획 (MPS)' },
            { key: "bom", href: "/production?tab=boms", label: t('sub.production.bom') },
            { key: "mrp", href: "/production/mrp", label: t('sub.production.mrp') || '자재소요량 (MRP)' }
          ]
        },
        {
          key: "prod-group-2",
          label: t('group.production.execution') || "공정 & 생산 지시",
          items: [
            { key: "routing", href: "/production/routing", label: t('sub.production.routing') || '공정/라우팅 관리' },
            { key: "orders", href: "/production?tab=orders", label: t('sub.production.orders') },
            { key: "shifts", href: "/production/shifts", label: t('sub.production.shifts') || '교대근무 관리' }
          ]
        },
        {
          key: "prod-group-3",
          label: t('group.production.quality') || "설비 & 품질 검증",
          items: [
            { key: "equipment", href: "/production/equipment", label: t('sub.production.equipment') || '설비 ․ 예지보전' },
            { key: "qc", href: "/production/qc", label: t('sub.production.qc') || '품질검사 (QC)' },
            { key: "shadow-tracker", href: "/production/shadow-tracker", label: t('sub.production.shadow') }
          ]
        }
      ]
    },
    {
      key: "sales",
      permissionKey: "canViewSales",
      label: t('mod.sales'),
      icon: CreditCard,
      enabled: hasModule("sales"),
      groups: [
        {
          key: "sales-group-1",
          label: t('group.sales.management') || "영업 & 수주 현황",
          items: [
            { key: "dashboard", href: "/sales", label: t('sub.sales.dashboard') },
            { key: "quotes", href: "/orders/estimates", label: t('sub.sales.quotes') || '견적 관리' },
            { key: "orders", href: "/sales?tab=orders", label: t('sub.sales.orders') || '수주 등록' },
            { key: "approvals", href: "/sales?tab=approvals", label: t('sub.sales.approvals') || '발주 결재함' },
            { key: "collections", href: "/sales?tab=collections", label: t('sub.sales.collections') || '수금 관리' }
          ]
        },
        {
          key: "sales-group-2",
          label: t('group.sales.shipment') || "출하 & 단가 관리",
          items: [
            { key: "shipments", href: "/sales?tab=shipment", label: t('sub.sales.shipments') || '영업 출하 관리' },
            { key: "pricing", href: "/sales?tab=pricing", label: t('sub.sales.pricing') || '거래처별 단가표', disabled: true },
            { key: "portal", href: "/sales?tab=portal", label: t('sub.sales.portal') || '고객 수주 포털', disabled: true }
          ]
        }
      ]
    },
    {
      key: "finance",
      permissionKey: "canViewFinance",
      label: t('mod.finance'),
      icon: Calculator,
      enabled: hasModule("finance"),
      groups: [
        {
          key: "fin-group-1",
          label: t('group.finance.entries') || "전표 & 장부 관리",
          items: [
            { key: "dashboard", href: "/finance", label: t('sub.finance.dashboard') },
            { key: "journal-entries", href: "/finance/journal-entries", label: t('sub.finance.journal_entries') || '일반전표' },
            { key: "general-ledger", href: "/finance/general-ledger", label: t('sub.finance.general_ledger') || '총계정원장' }
          ]
        },
        {
          key: "fin-group-2",
          label: t('group.finance.treasury') || "자금관리",
          items: [
            { key: "bank", href: "/finance/bank", label: t('sub.finance.bank') || '통장 스크래핑' },
            { key: "treasury", href: "/finance/treasury", label: t('sub.finance.treasury') || '시금고/자금 집행' },
            { key: "cards", href: "/finance/cards", label: t('sub.finance.cards') || '법인카드 관리' }
          ]
        },
        {
          key: "fin-group-3",
          label: t('group.finance.tax_mgmt') || "세무관리",
          items: [
            { key: "vat", href: "/finance/vat", label: t('sub.finance.vat') || '부가세 신고 자료' },
            { key: "tax-finance", href: "/finance/tax-finance", label: t('sub.finance.tax_finance') || '전자세금계산서' }
          ]
        },
        {
          key: "fin-group-4",
          label: t('group.finance.reports') || "리포트",
          items: [
            { key: "expenses", href: "/finance/expenses", label: t('sub.finance.expenses') || '경비 청구' },
            { key: "budget", href: "/finance/budget", label: t('sub.finance.budget') || '예산 관리' },
            { key: "aging", href: "/finance/aging", label: t('sub.finance.aging') || '채권/채무 연체분석' }
          ]
        }
      ]
    },
    {
      key: "hr",
      permissionKey: "canViewHr",
      label: t('mod.hr'),
      icon: Users,
      enabled: hasModule("hr"),
      groups: [
        {
          key: "hr-group-1",
          label: t('group.hr.attendance') || "근태 & 급여 집행",
          items: [
            { key: "dashboard", href: "/hr", label: t('sub.hr.dashboard') },
            { key: "attendance", href: "/hr?tab=attendance", label: t('sub.hr.attendance') },
            { key: "payroll", href: "/hr?tab=payroll", label: t('sub.hr.payroll') },
            { key: "leave", href: "/hr?tab=leave", label: t('sub.hr.leave') }
          ]
        },
        {
          key: "hr-group-2",
          label: t('group.hr.staff') || "인사 정보 & 채용/평가",
          items: [
            { key: "staff", href: "/hr?tab=staff", label: t('sub.hr.staff') },
            { key: "contracts", href: "/hr/contracts", label: t('sub.hr.contracts') || '전자 근로계약서' },
            { key: "insurances", href: "/hr/insurances", label: t('sub.hr.insurances') || '4대보험 정산' },
            { key: "recruiting", href: "/hr/recruiting", label: t('sub.hr.recruiting') || '채용 관리 (ATS)' },
            { key: "recruiting-logs", href: "/hr/recruiting/logs", label: t('sub.hr.recruiting_logs') || '채용 데이터 다운로드 이력' },
            { key: "evaluation", href: "/hr/evaluation", label: t('sub.hr.evaluation') || '360도 인사평가' },
            { key: "mbo", href: "/hr/mbo", label: t('sub.hr.mbo') || 'MBO 평가' },
            { key: "wbs-timesheet", href: "/hr/wbs-timesheet", label: t('sub.hr.wbs_timesheet') || 'WBS 타임시트' },
            { key: "compliance", href: "/hr?tab=compliance", label: t('sub.hr.compliance') || '법정 안전교육 이수 관리' }
          ]
        }
      ]
    },
    {
      key: "approval",
      permissionKey: "canViewApproval",
      label: t('mod.approval'),
      icon: FileCheck,
      enabled: hasModule("approval"),
      groups: [
        {
          key: "appr-group-1",
          label: t('group.approval.box') || "결재함 & 기안",
          items: [
            { key: "box", href: "/approval", label: t('sub.approval.box') || '전자결재함' },
            { key: "enterprise", href: "/approval/enterprise", label: t('sub.approval.enterprise') || '엔터프라이즈 결재선' }
          ]
        }
      ]
    },
    {
      key: "collaboration",
      permissionKey: "canViewCollaboration",
      label: t('mod.collaboration') || t('group.collaboration.main') || '팀 협업 워크스페이스',
      icon: Users,
      enabled: hasModule("collaboration"),
      groups: [
        {
          key: "collab-group-1",
          label: t('group.collaboration.main') || "팀 협업 워크스페이스",
          items: [
            { key: "dashboard", href: "/collaboration", label: t('sub.collaboration.dashboard') || t('팀 협업 대시보드') || '협업 대시보드' },
            { key: "tasks", href: "/collaboration?tab=tasks", label: t('sub.collaboration.tasks') || '프로젝트 작업 목록' },
            { key: "branches", href: "/collaboration?tab=branches", label: t('sub.collaboration.branches') || '지점별 업무 현황' },
            { key: "calendar", href: "/collaboration?tab=calendar", label: t('sub.collaboration.calendar') || '전사 공통 캘린더' }
          ]
        }
      ]
    }
  ]
}
