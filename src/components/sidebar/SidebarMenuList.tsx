"use client"

import React, { useState, useEffect } from 'react'
import {
  Globe, 
  Home, ClipboardList, Package, FolderTree, Settings, 
  HelpCircle, MessageSquare, HeadphonesIcon, LogOut, ChevronDown, 
  ChevronRight, Plus, Edit2, Trash2, Lock, Building2, Briefcase, 
  BarChart, Calculator, FileText, FileCheck, Users, CreditCard, Bell
} from 'lucide-react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { toast } from 'sonner'
import { useLanguage } from '@/contexts/LanguageContext'
import { useLocalizedRouter } from '@/hooks/useLocalizedRouter'
import { useDynamicMenu } from '@/hooks/useDynamicMenu'
import { getErpModules } from '@/data/erpModules'
import { hasPermission } from '@/utils/permissions'
import { SidebarGroupItem } from './SidebarGroupItem'
import { SidebarWarehouseSublist } from './SidebarWarehouseSublist'

// ...

interface NavItemProps {
  href: string
  icon: any
  label: string
  isActive?: boolean
  pathname: string
  onClose: () => void
  isLocked?: boolean
  onLockClick?: (featureName: string) => void
}

const NavItem = ({ 
  href, 
  icon: Icon, 
  label, 
  isActive, 
  pathname, 
  onClose, 
  isLocked, 
  onLockClick 
}: NavItemProps) => {
  const active = isActive ?? pathname === href

  const handleClick = (e: React.MouseEvent) => {
    if (isLocked) {
      e.preventDefault()
      if (onLockClick) {
        onLockClick(label)
      } else {
        toast.error("해당 요금제에서는 지원하지 않는 기능입니다. 플랜을 업그레이드해주세요.")
      }
      return
    }
    onClose()
  }

  return (
    <Link 
      href={href}
      prefetch={false}
      onClick={handleClick}
      className={`flex items-center gap-3.5 px-4 py-3 rounded-xl text-base font-semibold transition-colors ${
        active 
          ? "bg-blue-50 text-blue-600 dark:bg-blue-900/20 dark:text-blue-400" 
          : "text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800"
      } ${isLocked ? "opacity-50" : ""}`}
    >
      <Icon className="w-5.5 h-5.5 shrink-0" />
      <span className="flex-1 whitespace-normal break-keep leading-tight tracking-tight">{label}</span>
      {isLocked && <Lock className="w-4 h-4 text-neutral-400" />}
    </Link>
  )
}

interface SidebarMenuListProps {
  appUser: any
  pathname: string
  onClose: () => void
  lists: any[]
  hasListPermission: boolean
  isListsExpanded: boolean
  setIsListsExpanded: (v: boolean) => void
  editingListId: string | null
  setEditingListId: (v: string | null) => void
  editingListName: string
  setEditingListName: (v: string) => void
  handleSaveListName: (id: string) => void
  setEditingList: (v: any) => void
  setEditingListForm: (v: any) => void
  handleDeleteList: (id: string, name: string) => void
  setIsCreateModalOpen: (v: boolean) => void
  hasModule: (id: string) => boolean
  expandedErpModule: string | null
  toggleErpModule: (key: string) => void
  globalMenus: Record<string, boolean>
  setUpgradeFeature: (v: string | null) => void
  handleLogout: () => void
}

export default function SidebarMenuList({
  appUser,
  pathname,
  onClose,
  lists,
  hasListPermission,
  isListsExpanded,
  setIsListsExpanded,
  editingListId,
  setEditingListId,
  editingListName,
  setEditingListName,
  handleSaveListName,
  setEditingList,
  setEditingListForm,
  handleDeleteList,
  setIsCreateModalOpen,
  hasModule,
  expandedErpModule,
  toggleErpModule,
  globalMenus,
  setUpgradeFeature,
  handleLogout
}: SidebarMenuListProps) {
  const { t } = useLanguage()
  const localizedRouter = useLocalizedRouter()
  const { menus: dynamicMenus, isLoading: dynamicMenuLoading } = useDynamicMenu()

  // [보안 가드] 미승인 사용자(is_approved !== true)인 경우 ERP 모듈 구조 은폐
  const isApprovedUser = appUser?.is_approved === true || appUser?.role === 'master';

  // Use this to check active state based on search params
  const searchParams = useSearchParams()
  const activeTab = searchParams?.get('tab') || null

  // 2단계 그룹 아코디언 상태 관리 (모듈 키 기준 1개 그룹만 오픈)
  const [expandedGroupMap, setExpandedGroupMap] = useState<Record<string, string | null>>({});

  const toggleGroup = (modKey: string, groupKey: string) => {
    setExpandedGroupMap(prev => ({
      ...prev,
      [modKey]: prev[modKey] === groupKey ? null : groupKey
    }));
  };

  // 7대 ERP 모듈 전역 서브메뉴 Active 정밀 감지 헬퍼
  const isSubItemActive = (subHref: string) => {
    const [basePath, targetQuery] = subHref.split('?')

    if (basePath === '/scm' && pathname.startsWith('/orders/')) {
      const orderTab = pathname.replace('/orders/', '');
      const params = new URLSearchParams(targetQuery || '');
      const targetTab = params.get('tab');
      if (targetTab && (orderTab === targetTab || orderTab.startsWith(targetTab))) {
        return true;
      }
    }

    if (pathname !== basePath && !pathname.startsWith(basePath + '/')) {
      return false
    }

    if (!targetQuery) {
      if (activeTab) return false;
      return pathname === basePath;
    }

    const params = new URLSearchParams(targetQuery)
    const targetTab = params.get('tab')

    if (pathname === `${basePath}/${targetTab}`) {
      return true;
    }

    return activeTab === targetTab
  }

  // 현재 접속 URL이 위치한 모듈/그룹 자동 감지 및 오픈 (Auto-Expand)
  useEffect(() => {
    erpModules.forEach(mod => {
      if (mod.groups) {
        mod.groups.forEach(group => {
          const hasActiveChild = group.items.some(item => isSubItemActive(item.href));
          if (hasActiveChild) {
            setExpandedGroupMap(prev => ({
              ...prev,
              [mod.key]: group.key
            }));
          }
        });
      }
    });
  }, [pathname, activeTab]);

  const onLockClick = (featureName: string) => {
    setUpgradeFeature(featureName)
  }

  const handleLockedMenuClick = (menuName: string) => {
    toast.error(t('msg.noMenuAccess'))
  }

  const erpModules = getErpModules(t, hasModule);

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* Scrollable Nav Area */}
      <nav className="flex-1 overflow-y-auto px-4 pt-4 pb-32 space-y-1.5 custom-scrollbar">
        {/* 1위치: 메인 대시보드 */}
        <NavItem 
          href="/dashboard" 
          icon={Home} 
          label={t('nav.dashboard')} 
          pathname={pathname} 
          onClose={onClose} 
        />

        {/* 2위치: 경영 종합 분석 (구분선 바로 위) */}
        <NavItem 
          href="/analytics" 
          icon={BarChart} 
          label={t('nav.analytics') || '경영 종합 분석'} 
          pathname={pathname} 
          onClose={onClose} 
        />

        {/* ERP 확장 모듈 영역 (미승인 사용자인 경우 보안 차단) */}
        {isApprovedUser && (
          <div className="pt-4 pb-2 border-t border-neutral-200 dark:border-neutral-800 space-y-1">
            <span className="text-xs font-bold text-neutral-400 dark:text-neutral-500 uppercase tracking-wider pl-4 mb-2 block">{t('nav.erpModules')}</span>
            {erpModules.map((mod) => {
            if (globalMenus[mod.key] === false) {
              return null
            }

            const hasModulePermission = (mod as any).permissionKey ? hasPermission(appUser, (mod as any).permissionKey as any) : true;
            const isModuleActive = mod.enabled && hasModulePermission;
            const isExpanded = expandedErpModule === mod.key
            const Icon = mod.icon

            const currentActiveGroup = expandedGroupMap[mod.key];

            const processedGroups = (mod.groups || []).map(group => {
              const visibleItems = group.items.map(item => {
                let isLocked = false;
                if (globalMenus[mod.key + "_" + item.key] === false) return { ...item, hidden: true };
                
                if ((item as any).restricted) {
                  const reqRoles = (item as any).requiredRole || [];
                  const userRole = appUser?.role || "staff";
                  if (!reqRoles.includes(userRole)) {
                    isLocked = true;
                  }
                }
                return { ...item, hidden: false, isLocked };
              }).filter(item => !item.hidden);

              return { ...group, items: visibleItems };
            }).filter(group => group.items.length > 0);

            if (processedGroups.length === 0) {
              return null
            }

            return (
              <div key={mod.key} className="space-y-1">
                {/* 1단계: 모듈 헤더 */}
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
                  className={`flex items-center justify-between w-full px-4 py-3 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-300 text-base font-bold transition-colors ${!isModuleActive ? 'opacity-50' : ''}`}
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

                {/* 2단계: 모듈 펼쳐짐 ➔ 그룹 폴더 목록 */}
                {isModuleActive && isExpanded && (
                  <div className="pl-3 pr-1 space-y-1 py-1 border-l-2 border-neutral-200 dark:border-neutral-800 ml-6">
                    {processedGroups.map((group) => (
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

                    {/* 커스텀 렌더링: 창고 모듈일 때 동적 창고 목록 주입 */}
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
        )}

      </nav>

      {/* Sticky Bottom Footer: 슬림 패딩(p-2.5) 적용으로 메인 메뉴 가림 현상 원천 방어 */}
      <div className="shrink-0 p-2.5 border-t-2 border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 space-y-0.5 shadow-lg">
        <button
          onClick={() => { localizedRouter.push('/board/notice'); onClose(); }}
          className="w-full text-left"
        >
          <NavItem 
            href="/board/notice" 
            icon={MessageSquare} 
            label={t('nav.companyNotice')} 
            pathname={pathname} 
            onClose={onClose} 
          />
        </button>
        <button
          onClick={() => { localizedRouter.push('/system-notices'); onClose(); }}
          className="w-full text-left"
        >
          <NavItem 
            href="/system-notices" 
            icon={Bell} 
            label={t('nav.systemNotice')} 
            pathname={pathname} 
            onClose={onClose} 
          />
        </button>
        <div className="my-1 border-t border-neutral-200 dark:border-neutral-800" />
        <button
          onClick={() => { localizedRouter.push('/settings/billing'); onClose(); }}
          className="w-full text-left"
        >
          <NavItem 
            href="/settings/billing" 
            icon={CreditCard} 
            label={t('nav.billing')} 
            pathname={pathname} 
            onClose={onClose} 
          />
        </button>
        <button
          onClick={() => { localizedRouter.push('/settings'); onClose(); }}
          className="w-full text-left"
        >
          <NavItem 
            href="/settings" 
            icon={Settings} 
            label={t('nav.settings')} 
            pathname={pathname} 
            onClose={onClose} 
          />
        </button>
        <button 
          onClick={handleLogout}
          className="w-full flex items-center gap-3.5 px-3 py-2 rounded-xl font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors text-sm"
        >
          <LogOut className="w-4.5 h-4.5 shrink-0" />
          <span>{t('nav.logout')}</span>
        </button>
      </div>
    </div>
  )
}
