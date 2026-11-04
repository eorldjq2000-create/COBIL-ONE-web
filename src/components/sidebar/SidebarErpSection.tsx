"use client"

import React from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { Lock, ChevronDown, ChevronRight } from 'lucide-react'
import { hasPermission } from '@/utils/permissions'
import { resolveItemAccess } from '@/data/erpModules/menuAccess'
import { ErpCategoryDef, ErpModuleDef } from '@/data/erpModules/types'
import { SidebarWarehouseSublist } from './SidebarWarehouseSublist'

interface SidebarErpSectionProps {
  appUser: any; pathname: string; categories?: ErpCategoryDef[]; erpModules?: any[]
  modulesByKey?: Record<string, ErpModuleDef>; globalMenus: Record<string, boolean>
  expandedErpModule: string | null; expandedGroupMap: Record<string, string | null>
  toggleErpModule: (key: string) => void; toggleGroup: (modKey: string, groupKey: string) => void
  onLockClick: (featureName: string) => void; handleLockedMenuClick: (menuName: string) => void
  isSubItemActive: (href: string) => boolean; lists: any[]; hasListPermission: boolean
  isListsExpanded: boolean; setIsListsExpanded: (v: boolean) => void
  editingListId: string | null; setEditingListId: (v: string | null) => void
  editingListName: string; setEditingListName: (v: string) => void
  handleSaveListName: (id: string) => void; handleDeleteList: (id: string, name: string) => void
  setIsCreateModalOpen: (v: boolean) => void; onClose: () => void; t: (key: string) => string
}

export function SidebarErpSection({
  appUser, pathname, categories, erpModules, modulesByKey,
  globalMenus, expandedErpModule, expandedGroupMap,
  toggleErpModule, toggleGroup, onLockClick,
  handleLockedMenuClick, isSubItemActive, lists,
  hasListPermission, isListsExpanded, setIsListsExpanded,
  editingListId, setEditingListId, editingListName,
  setEditingListName, handleSaveListName, handleDeleteList,
  setIsCreateModalOpen, onClose, t
}: SidebarErpSectionProps) {
  const lang = (useParams()?.lang as string) || 'ko'
  const toLocaleHref = (h: string) => (!h || h === '#' || /^\/(?:ko|en|ja|zh)(\/|$)/.test(h)) ? h : `/${lang}${h.startsWith('/') ? h : `/${h}`}`
  const categoryList = categories || (erpModules as any) || []

  return (
    <div className="pt-4 pb-2 border-t border-neutral-200 dark:border-neutral-800 space-y-1">
      <span className="text-xs font-bold text-neutral-400 dark:text-neutral-500 uppercase tracking-wider pl-4 mb-2 block">
        {t('nav.erpModules')}
      </span>
      {categoryList.map((cat: ErpCategoryDef) => {
        const isExpanded = expandedErpModule === cat.key
        const Icon = cat.icon
        const currentActiveGroup = expandedGroupMap[cat.key]

        const processedGroups = (cat.groups || [])
          .map(group => {
            const visibleItems = group.items
              .map(item => {
                const access = resolveItemAccess(item, {
                  modulesByKey: modulesByKey || {},
                  globalMenus, appUser, hasPermission
                })
                return {
                  ...item,
                  hidden: access.hidden,
                  lock: access.lock,
                  lockLabel: access.lockLabel
                }
              })
              .filter(item => !item.hidden)

            return { ...group, items: visibleItems }
          })
          .filter(group => group.items.length > 0)

        if (processedGroups.length === 0) return null

        return (
          <div key={cat.key} className="space-y-1">
            <button
              onClick={() => toggleErpModule(cat.key)}
              className="flex items-center justify-between w-full px-4 py-3 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-300 text-base font-bold transition-colors"
            >
              <div className="flex items-center gap-3.5">
                <Icon className="w-5.5 h-5.5 shrink-0" />
                <span className="flex-1 text-left">{cat.label}</span>
              </div>
              {isExpanded ? (
                <ChevronDown className="w-4 h-4 text-blue-500" />
              ) : (
                <ChevronRight className="w-4 h-4 text-neutral-400" />
              )}
            </button>

            {isExpanded && (
              <div className="pl-3 pr-1 space-y-1 py-1 border-l-2 border-neutral-200 dark:border-neutral-800 ml-6">
                {processedGroups.map(group => {
                  const isGroupExpanded = currentActiveGroup === group.key
                  const hasActiveSub = group.items.some(item => isSubItemActive(item.href))

                  return (
                    <div key={group.key} className="space-y-1">
                      <button
                        onClick={() => toggleGroup(cat.key, group.key)}
                        className={`flex items-center justify-between w-full py-2 px-3 rounded-lg text-sm font-semibold transition-all ${
                          hasActiveSub
                            ? 'bg-blue-50/80 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400 font-bold'
                            : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800/80'
                        }`}
                      >
                        <span className="truncate">{group.label}</span>
                        {isGroupExpanded ? (
                          <ChevronDown className="w-3.5 h-3.5 shrink-0 text-blue-500" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 shrink-0 text-neutral-400" />
                        )}
                      </button>

                      {isGroupExpanded && (
                        <div className="pl-3 space-y-1 py-0.5 border-l border-blue-200 dark:border-blue-900/50 ml-3">
                          {group.items.map((sub: any, sIdx: number) => {
                            const isActive = isSubItemActive(sub.href)
                            const isLocked = sub.lock !== null

                            const handleSubClick = (e: React.MouseEvent) => {
                              if (sub.disabled) { e.preventDefault(); return }
                              if (sub.lock === 'billing') {
                                e.preventDefault(); onLockClick(sub.lockLabel || sub.label); return
                              }
                              if (sub.lock === 'permission' || sub.lock === 'role') {
                                e.preventDefault(); handleLockedMenuClick(sub.label); return
                              }
                              onClose()
                            }

                            return (
                              <Link
                                key={sub.key || sIdx}
                                href={sub.disabled || isLocked ? "#" : toLocaleHref(sub.href)}
                                prefetch={false}
                                onClick={handleSubClick}
                                className={`flex items-center justify-between text-xs py-1.5 px-3 rounded-md truncate transition-colors ${
                                  isActive
                                    ? "bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-300 font-bold shadow-2xs"
                                    : "text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 font-medium"
                                } ${isLocked || sub.disabled ? "opacity-50 cursor-not-allowed" : ""}`}
                              >
                                <span className="truncate">{sub.label}</span>
                                {sub.disabled && (
                                  <span className="ml-1.5 px-1.5 py-0.5 text-[10px] font-bold bg-neutral-200 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300 rounded shrink-0">
                                    {t('준비중') || '준비중'}
                                  </span>
                                )}
                                {isLocked && !sub.disabled && (
                                  <Lock className="w-3 h-3 text-neutral-400 shrink-0 ml-1.5" />
                                )}
                              </Link>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )
                })}

                {cat.key === 'cat-inventory' &&
                  Boolean(modulesByKey?.warehouse?.enabled) &&
                  hasPermission(appUser, 'canViewWarehouse') &&
                  globalMenus.warehouse !== false && (
                  <SidebarWarehouseSublist
                    isListsExpanded={isListsExpanded} setIsListsExpanded={setIsListsExpanded}
                    lists={lists} editingListId={editingListId} editingListName={editingListName}
                    setEditingListName={setEditingListName} handleSaveListName={handleSaveListName}
                    setEditingListId={setEditingListId} handleDeleteList={handleDeleteList}
                    hasListPermission={hasListPermission} setIsCreateModalOpen={setIsCreateModalOpen}
                    pathname={pathname} onClose={onClose} t={t}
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
