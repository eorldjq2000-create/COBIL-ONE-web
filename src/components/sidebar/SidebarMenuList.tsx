"use client"

import React from 'react'
import { 
  Home, ClipboardList, Package, FolderTree, Settings, 
  HelpCircle, MessageSquare, HeadphonesIcon, LogOut, ChevronDown, 
  ChevronRight, Plus, Edit2, Trash2, Lock, Building2, Briefcase, 
  BarChart, Calculator, FileText, FileCheck, Users, CreditCard 
} from 'lucide-react'
import Link from 'next/link'
import { toast } from 'sonner'
import { useLanguage } from '@/contexts/LanguageContext'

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
      onClick={handleClick}
      className={`flex items-center gap-3 px-4 py-3 rounded-xl font-medium transition-colors ${
        active 
          ? "bg-blue-50 text-blue-600 dark:bg-blue-900/20 dark:text-blue-400" 
          : "text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800"
      } ${isLocked ? "opacity-50" : ""}`}
    >
      <Icon className="w-5 h-5" />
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

  const onLockClick = (featureName: string) => {
    setUpgradeFeature(featureName)
  }

  // ERP 모듈별 메뉴 구성
  const erpModules = [
    {
      key: "warehouse",
      label: "스마트 창고 & 재고",
      icon: Package,
      enabled: true,
      subItems: [
        { key: "dashboard", href: "/warehouse", label: "재고 대시보드" },
        { key: "transactions", href: "/warehouse/transactions", label: "입출고 내역" },
        { key: "transfer", href: "/warehouse/branch-transfer", label: "지점 간 재고이동" },
        { key: "clients", href: "/warehouse/clients", label: "거래처 관리" }
      ]
    },
    {
      key: "sales",
      label: "스마트 영업 & 수주",
      icon: Briefcase,
      enabled: hasModule("sales"),
      subItems: [
        { key: "dashboard", href: "/sales", label: "영업 대시보드" },
        { key: "orders", href: "/sales/orders", label: "수주/발주 통합 관리" },
        { key: "approvals", href: "/sales/order-approvals", label: "발주 결재함" },
        { key: "collections", href: "/sales/collections", label: "수금 관리" }
      ]
    },
    {
      key: "finance",
      label: "스마트 회계 & 세무",
      icon: Calculator,
      enabled: hasModule("finance"),
      subItems: [
        { key: "dashboard", href: "/finance", label: "회계 대시보드" },
        { key: "expenses", href: "/finance/expenses", label: "지출 현황 (캘린더)" },
        { key: "ledger", href: "/finance/general-ledger", label: "총계정원장 (장부)" },
        { key: "journal", href: "/finance/journal-entries", label: "일반전표 관리" },
        { key: "tax", href: "/finance/tax-finance", label: "금융/세무 통합관리" }
      ]
    },
    {
      key: "production",
      label: "생산 & 다단계 BOM",
      icon: FolderTree,
      enabled: hasModule("production"),
      subItems: [
        { key: "dashboard", href: "/production", label: "생산 대시보드" },
        { key: "bom", href: "/production?tab=bom", label: "BOM 목록" },
        { key: "orders", href: "/production?tab=orders", label: "생산지시 현황" }
      ]
    },
    {
      key: "hr",
      label: "인사 마스터 & 급여대장",
      icon: Users,
      enabled: hasModule("hr"),
      subItems: [
        { key: "dashboard", href: "/hr", label: "인사 대시보드" },
        { key: "attendance", href: "/hr?tab=attendance", label: "근태 기록" },
        { key: "payroll", href: "/hr?tab=payroll", label: "급여 명세" },
        { key: "leave", href: "/hr?tab=leave", label: "연차및휴가" },
        { key: "staff", href: "/hr?tab=staff", label: "임직원권한" },
        { key: "recruiting", href: "/hr/recruiting", label: "채용교육 컴플라이언스" }
      ]
    },
    {
      key: "approval",
      label: "스마트 결재 라인",
      icon: FileCheck,
      enabled: hasModule("approval"),
      subItems: [
        { key: "dashboard", href: "/approval", label: "결재 대시보드" },
        { key: "mine", href: "/approval?tab=mine", label: "내 결재 문서" },
        { key: "pending", href: "/approval?tab=pending", label: "결재 대기함" }
      ]
    },
    {
      key: "scm",
      label: "스마트 SCM & 물류",
      icon: Package,
      enabled: true,
      subItems: [
        { key: "dashboard", href: "/scm", label: "SCM 대시보드" },
        { key: "estimates", href: "/orders/estimates", label: "견적서 관리" },
        { key: "inbound", href: "/orders/inbound", label: "입고 및 검수" },
        { key: "shipments", href: "/orders/shipments", label: "출하 및 배송추적" },
        { key: "returns", href: "/orders/returns", label: "반품/회수 심사" },
        { key: "inventory-audit", href: "/orders/inventory-audit", label: "재고 실사/조정" },
        { key: "quality-claims", href: "/orders/quality-claims", label: "품질 하자 클레임" }
      ]
    }
  ]

  return (
    <nav className="flex-1 overflow-y-auto px-4 py-4 space-y-1.5 no-scrollbar">
      {/* 1. 홈 / 대시보드 */}
      <NavItem 
        href="/dashboard" 
        icon={Home} 
        label="통합 대시보드" 
        pathname={pathname} 
        onClose={onClose} 
      />

      {/* 단일 창고 관련 메뉴 삭제 됨 (ERP 확장 모듈 - 스마트 창고 & 재고로 이동됨) */}

      {/* ERP 확장 모듈 영역 (대분류 아코디언) */}
      <div className="pt-4 pb-2 border-t border-neutral-200 dark:border-neutral-800">
        <span className="text-[10px] font-bold text-neutral-400 dark:text-neutral-500 uppercase tracking-wider pl-4 mb-2 block">ERP 확장 모듈</span>
        {erpModules.map((mod) => {
          // 글로벌 메뉴 관리에서 대메뉴가 비활성화(OFF)된 경우 사이드바에서 완전히 숨깁니다 (단, SCM은 기본 활성 유지)
          if (mod.key !== "scm" && globalMenus[mod.key] === false) {
            return null
          }

          const isModuleActive = mod.enabled
          const isExpanded = expandedErpModule === mod.key
          const Icon = mod.icon

          // 켜져 있는 서브메뉴만 필터링합니다. (설정이 없거나 true인 것만 노출)
          const visibleSubItems = mod.subItems.filter(sub => {
            if (mod.key === "scm") return true // SCM은 개별 제어에서 예외 처리
            return globalMenus[mod.key + "_" + sub.key] !== false
          })

          // 서브메뉴가 다 꺼졌다면 대메뉴 아코디언 자체도 의미가 없으므로 노출하지 않습니다.
          if (mod.key !== "scm" && visibleSubItems.length === 0) {
            return null
          }

          return (
            <div key={mod.key} className="space-y-1">
              <button 
                onClick={() => {
                  if (!isModuleActive) {
                    onLockClick(mod.label)
                    return
                  }
                  toggleErpModule(mod.key)
                }}
                className={`flex items-center justify-between w-full px-4 py-3 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-400 font-medium transition-colors ${!isModuleActive ? 'opacity-50' : ''}`}
              >
                <div className="flex items-center gap-3">
                  <Icon className="w-5 h-5" />
                  <span className="flex-1 text-left">{mod.label}</span>
                </div>
                {!isModuleActive ? (
                  <Lock className="w-4 h-4 text-neutral-400" />
                ) : isExpanded ? (
                  <ChevronDown className="w-4 h-4" />
                ) : (
                  <ChevronRight className="w-4 h-4" />
                )}
               </button>
 
               {isModuleActive && isExpanded && (
                 <div className="pl-4 pr-1 space-y-1 py-1 border-l border-neutral-200 dark:border-neutral-800 ml-6">
                   {visibleSubItems.map((sub, sIdx) => (
                     <Link 
                       key={sIdx}
                       href={sub.href}
                       onClick={onClose}
                       className={`block text-xs py-2 px-3 rounded-lg truncate transition-colors ${
                         pathname === sub.href || pathname.startsWith(sub.href + '?')
                           ? "bg-blue-50/70 text-blue-600 dark:bg-blue-900/10 font-bold" 
                           : "text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200"
                       }`}
                     >
                       {sub.label}
                     </Link>
                  ))}
                  
                  {/* 커스텀 렌더링: 창고 모듈일 때 동적 창고 목록 주입 */}
                  {mod.key === 'warehouse' && (
                    <div className="pt-2 mt-2 border-t border-neutral-100 dark:border-neutral-800">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setIsListsExpanded(!isListsExpanded);
                        }}
                        className="flex items-center justify-between w-full px-3 py-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-400 transition-colors"
                      >
                        <span className="text-[10px] font-bold uppercase tracking-wider">개별 창고 목록</span>
                        {isListsExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                      </button>

                      {isListsExpanded && (
                        <div className="mt-1 space-y-1 border-l border-neutral-200 dark:border-neutral-800 ml-3 pl-1">
                          {lists.map(list => (
                            <div key={list.list_id} className="group flex items-center justify-between gap-1.5">
                          {editingListId === list.list_id ? (
                            <div className="flex-1 flex gap-1 p-1 bg-neutral-50 rounded-lg ml-2">
                              <input 
                                autoFocus
                                type="text" 
                                value={editingListName}
                                onChange={e => setEditingListName(e.target.value)}
                                onKeyDown={e => e.key === 'Enter' && handleSaveListName(list.list_id)}
                                className="flex-1 px-2 py-1 text-[10px] border rounded focus:outline-none text-neutral-850 dark:text-white"
                              />
                              <button onClick={() => handleSaveListName(list.list_id)} className="p-1 text-blue-600 hover:bg-blue-100 rounded text-[10px] font-bold">변경</button>
                            </div>
                          ) : (
                            <>
                              <Link 
                                href={`/warehouse/lists/${list.list_id}`}
                                onClick={onClose}
                                className={`flex-1 text-xs py-1.5 px-3 rounded-lg truncate transition-colors ${
                                  pathname === `/warehouse/lists/${list.list_id}` 
                                    ? "bg-blue-50/70 text-blue-600 dark:bg-blue-900/10 font-bold" 
                                    : "text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200"
                                }`}
                              >
                                {list.list_name}
                              </Link>
                              {hasListPermission && (
                                <div className="flex gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity pr-1">
                                  <button 
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      setEditingListId(list.list_id)
                                      setEditingListName(list.list_name)
                                    }}
                                    className="p-1 text-neutral-400 hover:text-blue-600 hover:bg-neutral-100 rounded-md transition-colors"
                                  >
                                    <Edit2 className="w-3 h-3" />
                                  </button>
                                  <button 
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      handleDeleteList(list.list_id, list.list_name)
                                    }}
                                    className="p-1 text-neutral-400 hover:text-red-500 hover:bg-neutral-100 rounded-md transition-colors"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      ))}
                      
                      {lists.length === 0 && (
                        <p className="text-[10px] text-neutral-400 italic py-1 pl-3">생성된 창고가 없습니다.</p>
                      )}

                      {hasListPermission && (
                        <button 
                          onClick={() => setIsCreateModalOpen(true)}
                          className="flex items-center gap-1.5 w-full pl-3 py-1.5 mt-1 text-[10px] font-bold text-blue-600 hover:text-blue-700 transition-colors"
                        >
                          <Plus className="w-3 h-3" />
                          <span>새 창고 추가</span>
                        </button>
                      )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>

  const { t } = useLanguage();

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* Scrollable Nav Area */}
      <nav className="flex-1 overflow-y-auto px-4 py-4 space-y-1.5 custom-scrollbar">
        {/* 1. 구독 & 결제 바로가기 */}
        <NavItem 
          href="/settings/billing" 
          icon={CreditCard} 
          label={t('nav.billing')} 
          pathname={pathname} 
          onClose={onClose} 
        />

        {/* 2. 대시보드 */}
        <NavItem 
          href="/warehouse" 
          icon={Home} 
          label={t('nav.dashboard')} 
          pathname={pathname} 
          onClose={onClose} 
        />

        {/* 3. ERP 모듈 서브메뉴 그룹 */}
        <div className="space-y-1 pt-2">
          <div className="px-3 py-1 text-[11px] font-bold text-neutral-400 uppercase tracking-wider">
            ERP 모듈 메뉴
          </div>
          {erpModules.map((module) => {
            const isExpanded = expandedErpModule === module.key;
            const ModuleIcon = module.icon;
            
            return (
              <div key={module.key} className="space-y-1">
                <button
                  onClick={() => {
                    if (!module.enabled) {
                      onLockClick(module.label);
                      return;
                    }
                    toggleErpModule(module.key);
                  }}
                  className={`w-full flex items-center justify-between px-4 py-3 rounded-xl font-medium transition-colors ${
                    !module.enabled ? "opacity-50 hover:bg-neutral-100 dark:hover:bg-neutral-800" :
                    isExpanded 
                      ? "bg-neutral-100 text-neutral-900 dark:bg-neutral-800 dark:text-white" 
                      : "text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <ModuleIcon className="w-5 h-5" />
                    <span>{module.label}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    {!module.enabled && <Lock className="w-4 h-4 text-neutral-400" />}
                    {module.enabled && (
                      isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />
                    )}
                  </div>
                </button>

                {isExpanded && module.enabled && (
                  <div className="ml-4 pl-3 border-l-2 border-neutral-200 dark:border-neutral-800 space-y-1 py-1">
                    {module.subItems.map((sub) => (
                      <Link
                        key={sub.key}
                        href={sub.href}
                        onClick={onClose}
                        className={`block px-3 py-2 rounded-lg text-sm transition-colors ${
                          pathname === sub.href
                            ? "bg-blue-50 text-blue-600 dark:bg-blue-900/20 dark:text-blue-400 font-semibold"
                            : "text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
                        }`}
                      >
                        {sub.label}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* 4. 온라인 회의 & 공지사항 */}
        <div className="pt-2 space-y-1 border-t border-neutral-100 dark:border-neutral-800 mt-2">
          <NavItem 
            href="/meetings" 
            icon={HeadphonesIcon} 
            label={t('nav.meetings')} 
            pathname={pathname} 
            onClose={onClose} 
          />
          <NavItem 
            href="/board/notice" 
            icon={MessageSquare} 
            label={t('nav.notice')} 
            pathname={pathname} 
            onClose={onClose} 
          />
        </div>
      </nav>

      {/* Sticky Bottom Footer: 시스템 설정 & 로그아웃 */}
      <div className="shrink-0 p-4 border-t border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-1 shadow-lg">
        <NavItem 
          href="/settings" 
          icon={Settings} 
          label={t('nav.settings')} 
          pathname={pathname} 
          onClose={onClose} 
        />
        <button 
          onClick={handleLogout}
          className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors text-sm"
        >
          <LogOut className="w-4 h-4" />
          <span>{t('nav.logout')}</span>
        </button>
      </div>
    </div>
  )
}
