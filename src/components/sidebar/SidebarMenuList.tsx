"use client"

import React, { useState, useEffect, useRef } from 'react'
import { Home, BarChart } from 'lucide-react'
import { useSearchParams } from 'next/navigation'
import { toast } from 'sonner'
import { useLanguage } from '@/contexts/LanguageContext'
import { useFeatureFlags } from '@/contexts/FeatureFlagContext'
import { getErpModules } from '@/data/erpModules'
import { getErpCategories } from '@/data/erpModules/categories'
import { ErpModuleDef } from '@/data/erpModules/types'
import { NavItem } from './SidebarNavItem'
import { SidebarErpSection } from './SidebarErpSection'
import { SidebarFooterNav } from './SidebarFooterNav'
import { findActiveCategory, isSubItemActive as checkSubItemActive } from '@/data/erpModules/activeCategory'

function isGroupEnabled(catKey: string, grpKey: string, isModuleEnabled: (id: string) => boolean): boolean {
  if (catKey === 'cat-management') return isModuleEnabled('D')
  if (catKey === 'cat-finance') return isModuleEnabled('F')
  if (catKey === 'cat-hr') return isModuleEnabled('H')
  if (catKey === 'cat-approval') return isModuleEnabled('A')
  if (catKey === 'cat-collab') return isModuleEnabled('G')
  if (catKey === 'cat-sales-purchase') {
    if (grpKey === 'sales') return isModuleEnabled('S')
    if (grpKey === 'purchase') return isModuleEnabled('P')
    if (grpKey === 'trade') return isModuleEnabled('T')
    if (grpKey === 'clients') return isModuleEnabled('S') || isModuleEnabled('I')
  }
  if (catKey === 'cat-inventory') {
    if (grpKey === 'inventory') return isModuleEnabled('I')
    if (grpKey === 'operations') return isModuleEnabled('L')
  }
  if (catKey === 'cat-production') {
    if (grpKey === 'quality') return isModuleEnabled('Q')
    return isModuleEnabled('N')
  }
  return true
}

interface SidebarMenuListProps {
  appUser: any; pathname: string; onClose: () => void; lists: any[]; hasListPermission: boolean
  isListsExpanded: boolean; setIsListsExpanded: (v: boolean) => void
  editingListId: string | null; setEditingListId: (v: string | null) => void
  editingListName: string; setEditingListName: (v: string) => void
  handleSaveListName: (id: string) => void; setEditingList: (v: any) => void
  setEditingListForm: (v: any) => void; handleDeleteList: (id: string, name: string) => void
  setIsCreateModalOpen: (v: boolean) => void; hasModule: (id: string) => boolean
  expandedErpModule: string | null; toggleErpModule: (key: string, forceOpen?: boolean) => void
  setExpandedErpModule?: (v: string | null) => void
  globalMenus: Record<string, boolean>; setUpgradeFeature: (v: string | null) => void; handleLogout: () => void
}

export default function SidebarMenuList(props: SidebarMenuListProps) {
  const {
    appUser, pathname, onClose, lists, hasListPermission, isListsExpanded, setIsListsExpanded,
    editingListId, setEditingListId, editingListName, setEditingListName, handleSaveListName,
    handleDeleteList, setIsCreateModalOpen, hasModule, expandedErpModule, toggleErpModule,
    setExpandedErpModule, globalMenus, setUpgradeFeature, handleLogout
  } = props
  const { t } = useLanguage()
  const { isModuleEnabled } = useFeatureFlags()
  const searchParams = useSearchParams()
  const activeTab = searchParams?.get('tab') || null

  const isApprovedUser = appUser?.is_approved === true || appUser?.role === 'master'
  const [expandedGroupMap, setExpandedGroupMap] = useState<Record<string, string | null>>({})

  const toggleGroup = (modKey: string, groupKey: string) => {
    setExpandedGroupMap(prev => ({
      ...prev,
      [modKey]: prev[modKey] === groupKey ? null : groupKey
    }))
  }

  const isSubItemActive = (subHref: string) => checkSubItemActive(subHref, pathname, activeTab)

  const rawErpModules = React.useMemo(() => getErpModules(t, hasModule), [t, hasModule])
  const rawCategories = React.useMemo(() => getErpCategories(t, hasModule), [t, hasModule])

  const categories = React.useMemo(() => {
    return rawCategories
      .map(cat => ({
        ...cat,
        groups: cat.groups.filter(grp => isGroupEnabled(cat.key, grp.key, isModuleEnabled))
      }))
      .filter(cat => cat.groups.length > 0)
  }, [rawCategories, isModuleEnabled])

  const erpModules = React.useMemo(() => {
    return rawErpModules.filter(mod => {
      const k = mod.key
      if (k === 'finance') return isModuleEnabled('F')
      if (k === 'hr') return isModuleEnabled('H')
      if (k === 'approval') return isModuleEnabled('A')
      if (k === 'collaboration') return isModuleEnabled('G')
      if (k === 'sales') return isModuleEnabled('S')
      if (k === 'scm') return isModuleEnabled('P') || isModuleEnabled('L') || isModuleEnabled('T')
      if (k === 'warehouse') return isModuleEnabled('I')
      if (k === 'production') return isModuleEnabled('N') || isModuleEnabled('Q')
      return true
    })
  }, [rawErpModules, isModuleEnabled])

  const modulesByKey = React.useMemo(() => {
    const map: Record<string, ErpModuleDef> = {}
    for (const mod of erpModules) { map[mod.key] = mod }
    return map
  }, [erpModules])

  const categoriesRef = useRef(categories)
  categoriesRef.current = categories
  const setExpandedErpModuleRef = useRef(setExpandedErpModule)
  setExpandedErpModuleRef.current = setExpandedErpModule
  const toggleErpModuleRef = useRef(toggleErpModule)
  toggleErpModuleRef.current = toggleErpModule

  useEffect(() => {
    const active = findActiveCategory(categoriesRef.current, pathname, activeTab)
    if (active) {
      const cKey = active.categoryKey
      const gKey = active.groupKey
      setExpandedGroupMap(prev => (prev[cKey] === gKey ? prev : { ...prev, [cKey]: gKey }))
      if (setExpandedErpModuleRef.current) {
        setExpandedErpModuleRef.current(cKey)
      } else {
        toggleErpModuleRef.current(cKey, true)
      }
    }
  }, [pathname, activeTab])

  const onLockClick = (featureName: string) => { setUpgradeFeature(featureName) }
  const handleLockedMenuClick = () => { toast.error(t('msg.noMenuAccess')) }

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      <nav className="flex-1 overflow-y-auto px-4 pt-4 pb-32 space-y-1.5 custom-scrollbar">
        <NavItem 
          href="/dashboard" 
          icon={Home} 
          label={t('nav.dashboard')} 
          pathname={pathname} 
          onClose={onClose} 
        />
        {isModuleEnabled('D') && (
          <NavItem 
            href="/analytics" 
            icon={BarChart} 
            label={t('nav.analytics') || '경영 종합 분석'} 
            pathname={pathname} 
            onClose={onClose} 
          />
        )}

        {isApprovedUser && (
          <SidebarErpSection
            appUser={appUser}
            pathname={pathname}
            categories={categories}
            erpModules={erpModules}
            modulesByKey={modulesByKey}
            globalMenus={globalMenus}
            expandedErpModule={expandedErpModule}
            expandedGroupMap={expandedGroupMap}
            toggleErpModule={toggleErpModule}
            toggleGroup={toggleGroup}
            onLockClick={onLockClick}
            handleLockedMenuClick={handleLockedMenuClick}
            isSubItemActive={isSubItemActive}
            lists={lists}
            hasListPermission={hasListPermission}
            isListsExpanded={isListsExpanded}
            setIsListsExpanded={setIsListsExpanded}
            editingListId={editingListId}
            setEditingListId={setEditingListId}
            editingListName={editingListName}
            setEditingListName={setEditingListName}
            handleSaveListName={handleSaveListName}
            handleDeleteList={handleDeleteList}
            setIsCreateModalOpen={setIsCreateModalOpen}
            onClose={onClose}
            t={t}
          />
        )}
      </nav>

      <SidebarFooterNav
        pathname={pathname}
        onClose={onClose}
        handleLogout={handleLogout}
        t={t}
      />
    </div>
  )
}
