"use client"

import React from 'react'
import { Lock, ChevronDown, ChevronRight } from 'lucide-react'
import { hasPermission } from '@/utils/permissions'
import { SidebarGroupItem } from './SidebarGroupItem'
import { SidebarWarehouseSublist } from './SidebarWarehouseSublist'

interface SidebarErpSectionProps {
  appUser: any
  pathname: string
  erpModules: any[]
  globalMenus: Record<string, boolean>
  expandedErpModule: string | null
  expandedGroupMap: Record<string, string | null>
  toggleErpModule: (key: string) => void
  toggleGroup: (modKey: string, groupKey: string) => void
  onLockClick: (featureName: string) => void
  handleLockedMenuClick: (menuName: string) => void
  isSubItemActive: (href: string) => boolean
  lists: any[]
  hasListPermission: boolean
  isListsExpanded: boolean
  setIsListsExpanded: (v: boolean) => void
  editingListId: string | null
  setEditingListId: (v: string | null) => void
  editingListName: string
  setEditingListName: (v: string) => void
  handleSaveListName: (id: string) => void
  handleDeleteList: (id: string, name: string) => void
  setIsCreateModalOpen: (v: boolean) => void
  onClose: () => void
  t: (key: string) => string
}

export function SidebarErpSection({
  appUser,
  pathname,
  erpModules,
  globalMenus,
  expandedErpModule,
  expandedGroupMap,
  toggleErpModule,
  toggleGroup,
  onLockClick,
  handleLockedMenuClick,
  isSubItemActive,
  lists,
  hasListPermission,
  isListsExpanded,
  setIsListsExpanded,
  editingListId,
  setEditingListId,
  editingListName,
  setEditingListName,
  handleSaveListName,
  handleDeleteList,
  setIsCreateModalOpen,
  onClose,
  t
}: SidebarErpSectionProps) {
  return (
    <div className="pt-4 pb-2 border-t border-neutral-200 dark:border-neutral-800 space-y-1">
      <span className="text-xs font-bold text-neutral-400 dark:text-neutral-500 uppercase tracking-wider pl-4 mb-2 block">
        {t('nav.erpModules')}
      </span>
      {erpModules.map((mod) => {
        if (globalMenus[mod.key] === false) return null

        const hasModulePermission = (mod as any).permissionKey
          ? hasPermission(appUser, (mod as any).permissionKey as any)
          : true
        const isModuleActive = mod.enabled && hasModulePermission
        const isExpanded = expandedErpModule === mod.key
        const Icon = mod.icon
        const currentActiveGroup = expandedGroupMap[mod.key]

        const processedGroups = (mod.groups || [])
          .map((group: any) => {
            const visibleItems = group.items
              .map((item: any) => {
                let isLocked = false
                if (globalMenus[mod.key + '_' + item.key] === false) return { ...item, hidden: true }

                if ((item as any).restricted) {
                  const reqRoles = (item as any).requiredRole || []
                  const userRole = appUser?.role || 'staff'
                  if (!reqRoles.includes(userRole)) {
                    isLocked = true
                  }
                }
                return { ...item, hidden: false, isLocked }
              })
              .filter((item: any) => !item.hidden)

            return { ...group, items: visibleItems }
          })
          .filter((group: any) => group.items.length > 0)

        if (processedGroups.length === 0) return null

        return (
          <div key={mod.key} className="space-y-1">
            <button
              onClick={() => {
                if (!mod.enabled) {
                  onLockClick(mod.label)
                  return
                }
                if (!hasModulePermission) {
                  handleLockedMenuClick(mod.label)
                  return
                }
                toggleErpModule(mod.key)
              }}
              className={`flex items-center justify-between w-full px-4 py-3 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-300 text-base font-bold transition-colors ${
                !isModuleActive ? 'opacity-50' : ''
              }`}
            >
              <div className="flex items-center gap-3.5">
                <Icon className="w-5.5 h-5.5 shrink-0" />
                <span className="flex-1 text-left">{mod.label}</span>
              </div>
              {!isModuleActive ? (
                <Lock className="w-4 h-4 text-neutral-400" />
              ) : isExpanded ? (
                <ChevronDown className="w-4 h-4 text-blue-500" />
              ) : (
                <ChevronRight className="w-4 h-4 text-neutral-400" />
              )}
            </button>

            {isModuleActive && isExpanded && (
              <div className="pl-3 pr-1 space-y-1 py-1 border-l-2 border-neutral-200 dark:border-neutral-800 ml-6">
                {processedGroups.map((group: any) => (
                  <SidebarGroupItem
                    key={group.key}
                    modKey={mod.key}
                    group={group}
                    currentActiveGroup={currentActiveGroup}
                    hasModulePermission={hasModulePermission}
                    isSubItemActive={isSubItemActive}
                    toggleGroup={toggleGroup}
                    handleLockedMenuClick={handleLockedMenuClick}
                    onClose={onClose}
                    t={t}
                  />
                ))}

                {mod.key === 'warehouse' && (
                  <SidebarWarehouseSublist
                    isListsExpanded={isListsExpanded}
                    setIsListsExpanded={setIsListsExpanded}
                    lists={lists}
                    editingListId={editingListId}
                    editingListName={editingListName}
                    setEditingListName={setEditingListName}
                    handleSaveListName={handleSaveListName}
                    setEditingListId={setEditingListId}
                    handleDeleteList={handleDeleteList}
                    hasListPermission={hasListPermission}
                    setIsCreateModalOpen={setIsCreateModalOpen}
                    pathname={pathname}
                    onClose={onClose}
                    t={t}
                  />
                )}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
