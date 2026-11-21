import {
  TrendingUp, ShoppingCart, Package, FolderTree,
  Calculator, Users, FileCheck, LucideIcon
} from 'lucide-react'
import { ErpCategoryDef, CategoryItem, ErpSubItem } from './types'
import { getErpModules } from '../erpModules'

type RawItem =
  | [string, string]
  | [string, string, string]
  | [string, string, string, string]
  | ['NEW', string, string, string]
  | ['MERGE', string, string, string, [string, string][]]

type RawGroup = [string, string, string, RawItem[]]
type RawCategory = [string, string, string, LucideIcon, RawGroup[]]

function parseRawItem(raw: RawItem, itemMap: Map<string, ErpSubItem>, translate: any): CategoryItem {
  if (raw[0] === 'NEW') {
    const [, key, href, labelKey] = raw
    return {
      key: key || '', href: href || '', label: translate(labelKey) || '',
      sources: [], restricted: true, requiredRole: ['master', 'admin']
    }
  }
  if (raw[0] === 'MERGE') {
    const [, key, href, labelKey, srcPairs] = raw
    return {
      key: key || '', href: href || '', label: translate(labelKey) || '',
      sources: (srcPairs || []).map(([mod, itemKey]) => ({ module: mod, itemKey }))
    }
  }
  const [mod, itemKey, labelKey, customKey] = raw
  const oldItem = itemMap.get(`${mod}.${itemKey}`)
  return {
    key: customKey || itemKey,
    href: oldItem?.href || '',
    label: labelKey ? (translate(labelKey) || oldItem?.label || '') : (oldItem?.label || ''),
    disabled: oldItem?.disabled,
    sources: [{ module: mod, itemKey }]
  }
}

export const RAW_CATEGORIES: RawCategory[] = [
  ['cat-management', 'cat.management', '경영', TrendingUp, [
    ['analytics', 'catgroup.analytics', '경영 분석', [
      ['NEW', 'bi', '/analytics/bi', 'catitem.bi'], ['NEW', 'ai-governance', '/ai-governance', 'catitem.ai_governance']
    ]]
  ]],
  ['cat-sales-purchase', 'cat.sales_purchase', '영업·구매', ShoppingCart, [
    ['sales', 'catgroup.sales', '영업', [
      ['sales', 'dashboard'],
      ['MERGE', 'quotations', '/orders/quotations', 'catitem.quotes', [['sales', 'quotes'], ['scm', 'quotations']]],
      ['scm', 'sales-contracts', 'catitem.sales_contracts'], ['sales', 'orders'],
      ['scm', 'sales-orders', 'catitem.sales_orders_scm'], ['scm', 'edi', 'catitem.edi'],
      ['sales', 'approvals'], ['sales', 'collections'], ['sales', 'shipments'],
      ['scm', 'shipments', 'catitem.shipments_scm', 'scm-shipments'],
      ['sales', 'pricing'], ['sales', 'portal'], ['sales', 'crm'], ['sales', 'service'], ['sales', 'samples']
    ]],
    ['purchase', 'catgroup.purchase', '구매', [
      ['scm', 'estimates', 'catitem.supplier_quotes'], ['scm', 'purchase-request'],
      ['scm', 'purchase-orders'], ['scm', 'inbound'], ['scm', 'returns']
    ]],
    ['clients', 'catgroup.clients', '거래처', [['warehouse', 'clients']]],
    ['trade', 'catgroup.trade', '무역', [['scm', 'trade-docs'], ['scm', 'trade-lc'], ['scm', 'trade'], ['scm', 'trade-imports']]]
  ]],
  ['cat-inventory', 'cat.inventory', '재고·물류', Package, [
    ['inventory', 'catgroup.inventory', '재고', [
      ['warehouse', 'dashboard'], ['warehouse', 'listsMaster'], ['warehouse', 'shorts'],
      ['warehouse', 'inventory-audit'], ['warehouse', 'serials']
    ]],
    ['operations', 'catgroup.operations', '입출고', [
      ['warehouse', 'transactions'], ['warehouse', 'transfer'],
      ['scm', 'dashboard', '', 'scm-dashboard'], ['scm', 'pipeline']
    ]]
  ]],
  ['cat-production', 'cat.production', '생산·품질', FolderTree, [
    ['production-plan', 'catgroup.production_plan', '생산 계획', [
      ['production', 'dashboard'], ['production', 'forecast'], ['production', 'mps'],
      ['production', 'bom'], ['production', 'mrp'], ['production', 'crp']
    ]],
    ['process', 'catgroup.process', '공정', [
      ['production', 'routing'], ['production', 'orders'], ['production', 'shifts'],
      ['production', 'subcontract'], ['production', 'costing'], ['production', 'shadow-tracker']
    ]],
    ['equipment', 'catgroup.equipment', '설비', [['production', 'equipment']]],
    ['quality', 'catgroup.quality', '품질', [['production', 'qc'], ['scm', 'quality-claims'], ['production', 'certifications'], ['production', 'ehs']]]
  ]],
  ['cat-finance', 'cat.finance', '회계·세무', Calculator, [
    ['entries', 'catgroup.entries', '전표·장부', [
      ['finance', 'dashboard'], ['finance', 'journal-entries'],
      ['finance', 'general-ledger'], ['finance', 'statements'], ['finance', 'year-close']
    ]],
    ['treasury', 'catgroup.treasury', '자금', [
      ['finance', 'bank'], ['finance', 'treasury'], ['finance', 'cards'], ['finance', 'aging']
    ]],
    ['tax', 'catgroup.tax', '세무', [['finance', 'vat'], ['finance', 'tax-finance']]],
    ['expenses', 'catgroup.expenses', '경비·예산', [
      ['finance', 'expenses'], ['finance', 'budget'], ['finance', 'fixed-assets']
    ]]
  ]],
  ['cat-hr', 'cat.hr', '인사·급여', Users, [
    ['attendance', 'catgroup.attendance', '근태·휴가', [
      ['hr', 'dashboard'], ['hr', 'attendance'], ['hr', 'leave'], ['approval', 'my-leave'], ['hr', 'compliance']
    ]],
    ['payroll', 'catgroup.payroll', '급여', [
      ['hr', 'payroll'], ['hr', 'insurances'], ['hr', 'withholding'], ['hr', 'year-end']
    ]],
    ['personnel', 'catgroup.personnel', '인사', [['hr', 'staff'], ['hr', 'contracts']]],
    ['recruiting-eval', 'catgroup.recruiting_eval', '채용·평가', [
      ['hr', 'recruiting'], ['hr', 'recruiting-logs'], ['hr', 'evaluation'],
      ['hr', 'mbo'], ['hr', 'wbs-timesheet']
    ]]
  ]],
  ['cat-approval', 'mod.approval', '전자결재', FileCheck, [
    ['appr-group-1', 'group.approval.box', '결재함 & 기안', [['approval', 'box'], ['approval', 'enterprise']]]
  ]],
  ['cat-collab', 'mod.collaboration', '팀 협업 워크스페이스', Users, [
    ['collab-group-1', 'group.collaboration.main', '팀 협업 워크스페이스', [
      ['collaboration', 'dashboard'], ['collaboration', 'tasks'], ['collaboration', 'branches'],
      ['collaboration', 'calendar'], ['collaboration', 'notice'], ['collaboration', 'documents'],
      ['collaboration', 'helpdesk'], ['collaboration', 'projects'], ['collaboration', 'rental']
    ]]
  ]]
]

export function getErpCategories(translate: any, hasModule: (id: string) => boolean): ErpCategoryDef[] {
  const modules = getErpModules(translate, hasModule)
  const itemMap = new Map<string, ErpSubItem>()
  for (const moduleDef of modules) {
    for (const group of moduleDef.groups || []) {
      for (const item of group.items || []) {
        itemMap.set(`${moduleDef.key}.${item.key}`, item)
      }
    }
  }

  return RAW_CATEGORIES.map(([catKey, labelKey, fallback, icon, groups]) => ({
    key: catKey,
    label: translate(labelKey) || fallback,
    icon,
    groups: groups.map(([grpKey, gLabelKey, gFallback, items]) => ({
      key: grpKey,
      label: translate(gLabelKey) || gFallback,
      items: items.map(rawItem => parseRawItem(rawItem, itemMap, translate))
    }))
  }))
}
