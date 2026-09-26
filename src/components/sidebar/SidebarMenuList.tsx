"use client"

import React, { useState, useEffect } from 'react'
import { Home, BarChart } from 'lucide-react'
import { useSearchParams } from 'next/navigation'
import { toast } from 'sonner'
import { useLanguage } from '@/contexts/LanguageContext'
import { getErpModules } from '@/data/erpModules'
import { getErpCategories } from '@/data/erpModules/categories'
import { ErpModuleDef } from '@/data/erpModules/types'
import { NavItem } from './SidebarNavItem'
import { SidebarErpSection } from './SidebarErpSection'
import { SidebarFooterNav } from './SidebarFooterNav'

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

  const isSubItemActive = (subHref: string) => {
    const [basePath, targetQuery] = subHref.split('?')

    if (basePath === '/scm' && pathname.startsWith('/orders/')) {
      const orderTab = pathname.replace('/orders/', '')
      const params = new URLSearchParams(targetQuery || '')
      const targetTab = params.get('tab')
      if (targetTab && (orderTab === targetTab || orderTab.startsWith(targetTab))) {
        return true
      }
    }

    if (pathname !== basePath && !pathname.startsWith(basePath + '/')) {
      return false
    }

    if (!targetQuery) {
      if (activeTab) return false
      return pathname === basePath
    }

    const params = new URLSearchParams(targetQuery)
    const targetTab = params.get('tab')

    if (pathname === `${basePath}/${targetTab}`) {
      return true
    }

    return activeTab === targetTab
  }

  const erpModules = React.useMemo(() => getErpModules(t, hasModule), [t, hasModule])
  const categories = React.useMemo(() => getErpCategories(t, hasModule), [t, hasModule])

  const modulesByKey = React.useMemo(() => {
    const map: Record<string, ErpModuleDef> = {}
    for (const mod of erpModules) { map[mod.key] = mod }
    return map
  }, [erpModules])

  useEffect(() => {
    let activeCatKey: string | null = null
    let activeGroupKey: string | null = null

    for (const cat of categories) {
      for (const group of cat.groups || []) {
        if (group.items.some(item => isSubItemActive(item.href))) {
          activeCatKey = cat.key
          activeGroupKey = group.key
          break
        }
      }
      if (activeCatKey) break
    }

    if (activeCatKey && activeGroupKey) {
      const cKey = activeCatKey
      const gKey = activeGroupKey
      setExpandedGroupMap(prev => (prev[cKey] === gKey ? prev : { ...prev, [cKey]: gKey }))
      if (setExpandedErpModule) {
        setExpandedErpModule(cKey)
      } else if (expandedErpModule !== cKey) {
        toggleErpModule(cKey)
      }
    }
  }, [pathname, activeTab])

  const onLockClick = (featureName: string) => {
    setUpgradeFeature(featureName)
  }

  const handleLockedMenuClick = () => {
    toast.error(t('msg.noMenuAccess'))
  }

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
        <NavItem 
          href="/analytics" 
          icon={BarChart} 
          label={t('nav.analytics') || '경영 종합 분석'} 
          pathname={pathname} 
          onClose={onClose} 
        />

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
