import { Package, FolderTree } from 'lucide-react'
import { ErpModuleDef } from './types'

export function getOperationModules(t: any, hasModule: (id: string) => boolean): ErpModuleDef[] {
  return [
    {
      key: "warehouse",
      permissionKey: "canViewWarehouse",
      label: t('mod.warehouse'),
      icon: Package,
      enabled: hasModule("core"),
      groups: [
        {
          key: "w-group-1",
          label: t('group.warehouse.inventory') || "재고 관리",
          items: [
            { key: "dashboard", href: "/warehouse", label: t('sub.warehouse.dashboard') },
            { key: "listsMaster", href: "/warehouse/lists/master", label: t('sub.warehouse.listsMaster') || t('wh.listsMaster') || '전체 재고 목록' },
            { key: "shorts", href: "/warehouse/shorts", label: t('sub.warehouse.shorts') || t('wh.shorts') || '재고 부족 리포트' },
            { key: "inventory-audit", href: "/orders/inventory-audit", label: t('sub.scm.audit') },
            { key: "serials", href: "/warehouse/serials", label: t('시리얼 번호 관리') }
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
            { key: "quotations", href: "/orders/quotations", label: t('sub.scm.quotations') || '견적서 관리' },
            { key: "sales-contracts", href: "/orders/sales-contracts", label: t('sub.scm.sales_contracts') || '단가 계약' },
            { key: "sales-orders", href: "/orders/sales-orders", label: t('sub.scm.sales_orders') || '수주/매출 관리' },
            { key: "edi", href: "/orders/edi", label: t('sub.scm.edi') || 'EDI 문서함' },
            { key: "purchase-request", href: "/orders/request", label: t('sub.scm.purchase_request') || '구매요청서' },
            { key: "purchase-orders", href: "/orders/purchase-orders", label: t('sub.scm.purchase') || t('mod.purchase') || '발주/매입 관리' },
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
            { key: "returns", href: "/orders/returns", label: t('sub.scm.returns') },
            { key: "quality-claims", href: "/orders/quality-claims", label: t('sub.scm.claims') || '품질 하자 클레임' },
            { key: "trade-docs", href: "/orders/trade-docs", label: t('sub.scm.trade_docs') || '무역 서류' },
            { key: "trade-lc", href: "/orders/trade-docs/lc", label: t('sub.scm.trade_lc') || '신용장 관리' },
            { key: "trade", href: "/scm?tab=trade", label: t('widget.trade.title') || '무역 / L/C 신용장' },
            { key: "trade-imports", href: "/orders/imports", label: t('수입관리') }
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
            { key: "forecast", href: "/production/forecast", label: t('수요예측') },
            { key: "mps", href: "/production/mps", label: t('sub.production.mps') || '기준 생산 계획 (MPS)' },
            { key: "bom", href: "/production/bom", label: t('sub.production.bom') },
            { key: "mrp", href: "/production/mrp", label: t('sub.production.mrp') || '자재소요량 (MRP)' },
            { key: "crp", href: "/production/crp", label: t('능력소요계획(CRP)') }
          ]
        },
        {
          key: "prod-group-2",
          label: t('group.production.execution') || "공정 & 생산 지시",
          items: [
            { key: "routing", href: "/production/routing", label: t('sub.production.routing') || '공정/라우팅 관리' },
            { key: "orders", href: "/production?tab=orders", label: t('sub.production.orders') },
            { key: "shifts", href: "/production/shifts", label: t('sub.production.shifts') || '교대근무 관리' },
            { key: "subcontract", href: "/production/subcontract", label: t('외주발주') },
            { key: "costing", href: "/production/costing", label: t('원가 관리') }
          ]
        },
        {
          key: "prod-group-3",
          label: t('group.production.quality') || "설비 & 품질 검증",
          items: [
            { key: "equipment", href: "/production/equipment", label: t('sub.production.equipment') || '설비 ․ 예지보전' },
            { key: "qc", href: "/production/qc", label: t('sub.production.qc') || '품질검사 (QC)' },
            { key: "certifications", href: "/production/qc/certifications", label: t('인증 관리') },
            { key: "ehs", href: "/ehs", label: t('환경·산업안전 (중대재해처벌법)') },
            { key: "shadow-tracker", href: "/production/shadow-tracker", label: t('sub.production.shadow') }
          ]
        }
      ]
    }
  ]
}
