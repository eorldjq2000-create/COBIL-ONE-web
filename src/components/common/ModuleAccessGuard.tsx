"use client"

import React, { useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { doc, onSnapshot } from 'firebase/firestore'
import { db } from '@/lib/firebase'
import { isLocalInstallMode } from '@/lib/local/localMode'
import { useNormalizedPathname } from '@/hooks/useNormalizedPathname'
import UnderMaintenance from './UnderMaintenance'

export default function ModuleAccessGuard({ children }: { children: React.ReactNode }) {
  const pathname = useNormalizedPathname()
  const searchParams = useSearchParams()
  const [globalMenus, setGlobalMenus] = useState<Record<string, boolean> | null>(null)

  useEffect(() => {
    if (isLocalInstallMode() || !db) {
      setGlobalMenus({});
      return;
    }
    const unsub = onSnapshot(doc(db, "system_config", "menus"), (docSnap) => {
      if (docSnap.exists()) {
        setGlobalMenus(docSnap.data() as Record<string, boolean>)
      } else {
        setGlobalMenus({})
      }
    })
    return () => unsub()
  }, [])

  if (!globalMenus) {
    // 로딩 중에는 하위 컴포넌트를 그냥 보여주거나 스켈레톤 처리 (여기선 깜빡임 방지를 위해 children 렌더링)
    return <>{children}</>
  }

  // 1. 대분류 모듈 차단 체크
  const isModuleOff = (moduleKey: string, basePath: string) => {
    if (pathname.startsWith(basePath)) {
      if (globalMenus[moduleKey] === false) return true;
    }
    return false;
  }

  // 2. 세부 메뉴 탭 차단 체크
  const isSubMenuOff = (moduleKey: string, basePath: string, tabKey: string) => {
    if (pathname === basePath || pathname.startsWith(basePath + '/')) {
      const currentTab = searchParams ? searchParams.get('tab') : null;
      if (currentTab === tabKey || (tabKey === 'dashboard' && !currentTab)) {
        if (globalMenus[`${moduleKey}_${tabKey}`] === false) return true;
      }
    }
    return false;
  }

  // 차단 조건 검사
  let isBlocked = false;

  // 창고/재고 (warehouse)
  if (isModuleOff('warehouse', '/warehouse')) isBlocked = true;
  else if (pathname.startsWith('/warehouse')) {
    if (isSubMenuOff('warehouse', '/warehouse', 'dashboard')) isBlocked = true;
    if (isSubMenuOff('warehouse', '/warehouse', 'transactions')) isBlocked = true;
    if (isSubMenuOff('warehouse', '/warehouse', 'transfer')) isBlocked = true;
    if (isSubMenuOff('warehouse', '/warehouse', 'clients')) isBlocked = true;
  }
  if (pathname.startsWith('/orders/inventory-audit')) {
    if (globalMenus['warehouse'] === false || globalMenus['warehouse_inventory-audit'] === false) {
      isBlocked = true;
    }
  }

  // SCM/물류 (scm)
  const isInventoryAudit = pathname.startsWith('/orders/inventory-audit');
  if (!isInventoryAudit && (isModuleOff('scm', '/scm') || isModuleOff('scm', '/orders'))) isBlocked = true;
  else if (pathname.startsWith('/scm') || (pathname.startsWith('/orders') && !isInventoryAudit)) {
    if (isSubMenuOff('scm', '/scm', 'dashboard')) isBlocked = true;
    if (pathname.startsWith('/orders/estimates') && globalMenus['scm_estimates'] === false) isBlocked = true;
    if (pathname.startsWith('/orders/inbound') && globalMenus['scm_inbound'] === false) isBlocked = true;
    if (pathname.startsWith('/orders/shipments') && globalMenus['scm_shipments'] === false) isBlocked = true;
    if (pathname.startsWith('/orders/returns') && globalMenus['scm_returns'] === false) isBlocked = true;
    if (pathname.startsWith('/orders/quality-claims') && globalMenus['scm_quality-claims'] === false) isBlocked = true;
    if (pathname.startsWith('/orders/trade-docs/lc') && globalMenus['scm_trade-lc'] === false) isBlocked = true;
    else if (pathname.startsWith('/orders/trade-docs') && globalMenus['scm_trade-docs'] === false) isBlocked = true;
  }

  // 생산 (production)
  if (isModuleOff('production', '/production')) isBlocked = true;
  else if (pathname.startsWith('/production')) {
    if (isSubMenuOff('production', '/production', 'dashboard')) isBlocked = true;
    if (isSubMenuOff('production', '/production', 'bom')) isBlocked = true;
    if (isSubMenuOff('production', '/production', 'orders')) isBlocked = true;
  }

  // 영업 (sales)
  if (isModuleOff('sales', '/sales')) isBlocked = true;
  else if (pathname.startsWith('/sales')) {
    if (isSubMenuOff('sales', '/sales', 'dashboard')) isBlocked = true;
    if (isSubMenuOff('sales', '/sales', 'orders')) isBlocked = true;
    if (isSubMenuOff('sales', '/sales', 'approvals')) isBlocked = true;
    if (isSubMenuOff('sales', '/sales', 'collections')) isBlocked = true;
  }

  // 회계 (finance)
  if (isModuleOff('finance', '/finance')) isBlocked = true;
  else if (pathname.startsWith('/finance')) {
    if (isSubMenuOff('finance', '/finance', 'dashboard')) isBlocked = true;
    if (isSubMenuOff('finance', '/finance', 'expenses')) isBlocked = true;
    if (pathname.startsWith('/finance/general-ledger') && globalMenus['finance_ledger'] === false) isBlocked = true;
    if (pathname.startsWith('/finance/journal-entries') && globalMenus['finance_journal'] === false) isBlocked = true;
    if (pathname.startsWith('/finance/tax-finance') && globalMenus['finance_tax'] === false) isBlocked = true;
    if (pathname.startsWith('/finance/budget') && globalMenus['finance_budget'] === false) isBlocked = true;
    if (pathname.startsWith('/finance/cards') && globalMenus['finance_cards'] === false) isBlocked = true;
    if (pathname.startsWith('/finance/vat') && globalMenus['finance_vat'] === false) isBlocked = true;
  }

  // 인사 (hr)
  if (isModuleOff('hr', '/hr')) isBlocked = true;
  else if (pathname.startsWith('/hr')) {
    if (isSubMenuOff('hr', '/hr', 'dashboard')) isBlocked = true;
    if (isSubMenuOff('hr', '/hr', 'attendance')) isBlocked = true;
    if (isSubMenuOff('hr', '/hr', 'payroll')) isBlocked = true;
    if (isSubMenuOff('hr', '/hr', 'leave')) isBlocked = true;
    if (isSubMenuOff('hr', '/hr', 'staff')) isBlocked = true;
    if (pathname.startsWith('/hr/recruiting') && globalMenus['hr_recruiting'] === false) isBlocked = true;
    if (pathname.startsWith('/hr/contracts') && globalMenus['hr_contracts'] === false) isBlocked = true;
    if (pathname.startsWith('/hr/evaluation') && globalMenus['hr_evaluation'] === false) isBlocked = true;
    if (pathname.startsWith('/hr/insurances') && globalMenus['hr_insurances'] === false) isBlocked = true;
  }

  // 결재 (approval)
  if (isModuleOff('approval', '/approval')) isBlocked = true;
  else if (pathname.startsWith('/approval')) {
    if (isSubMenuOff('approval', '/approval', 'dashboard')) isBlocked = true;
    if (isSubMenuOff('approval', '/approval', 'mine')) isBlocked = true;
    if (isSubMenuOff('approval', '/approval', 'pending')) isBlocked = true;
  }

  // 협업 (collaboration)
  if (isModuleOff('collaboration', '/collaboration') || isModuleOff('collaboration', '/meetings')) isBlocked = true;
  else if (pathname.startsWith('/collaboration') || pathname.startsWith('/meetings')) {
    if (isSubMenuOff('collaboration', '/collaboration', 'dashboard')) isBlocked = true;
    if (isSubMenuOff('collaboration', '/collaboration', 'notice')) isBlocked = true;
    if (pathname.startsWith('/meetings') && globalMenus['collaboration_meetings'] === false) isBlocked = true;
  }

  if (isBlocked) {
    return <UnderMaintenance />
  }

  return <>{children}</>
}
