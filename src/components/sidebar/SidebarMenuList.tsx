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
import { hasPermission } from '@/utils/permissions'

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

  // ERP 모듈별 메뉴 구성 (7대 모듈 정합 2단계 그룹 아코디언 맵)
  const erpModules = [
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
            { key: "purchase-orders", href: "/scm?tab=purchase-orders", label: t('sub.scm.purchase') || t('mod.purchase') || '발주/매입 관리' },
            { key: "sales-orders", href: "/scm?tab=sales-orders", label: t('sub.scm.sales_orders') || '수주/매출 관리' },
            { key: "estimates", href: "/scm?tab=estimates", label: t('sub.scm.estimates') }
          ]
        },
        {
          key: "scm-group-2",
          label: t('group.scm.logistics') || "물류 & 입출고",
          items: [
            { key: "dashboard", href: "/scm", label: t('sub.scm.dashboard') },
            { key: "inbound", href: "/scm?tab=inbound", label: t('sub.scm.inbound') },
            { key: "shipments", href: "/scm?tab=shipments", label: t('sub.scm.shipments') },
            { key: "pipeline", href: "/scm?tab=pipeline", label: t('sub.scm.pipeline') || '통합 물류 파이프라인' }
          ]
        },
        {
          key: "scm-group-3",
          label: t('group.scm.quality') || "재고 & 품질/무역",
          items: [
            { key: "inventory-audit", href: "/scm?tab=inventory-audit", label: t('sub.scm.audit') },
            { key: "returns", href: "/scm?tab=returns", label: t('sub.scm.returns') },
            { key: "quality-claims", href: "/scm?tab=quality-claims", label: t('sub.scm.claims') || '품질 하자 클레임' },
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
            { key: "mps", href: "/production?tab=mps", label: t('sub.production.mps') || '기준 생산 계획 (MPS)' },
            { key: "bom", href: "/production?tab=boms", label: t('sub.production.bom') },
            { key: "mrp", href: "/production?tab=mrp", label: t('sub.production.mrp') || '자재소요량 (MRP)' }
          ]
        },
        {
          key: "prod-group-2",
          label: t('group.production.execution') || "공정 & 생산 지시",
          items: [
            { key: "routing", href: "/production?tab=routing", label: t('sub.production.routing') || '공정/라우팅 관리' },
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
      icon: Briefcase,
      enabled: hasModule("sales"),
      groups: [
        {
          key: "sales-group-1",
          label: t('group.sales.manage') || "영업 & 수주 관리",
          items: [
            { key: "dashboard", href: "/sales", label: t('sub.sales.dashboard') },
            { key: "orders", href: "/sales?tab=orders", label: t('sub.sales.orders') },
            { key: "approvals", href: "/sales?tab=approvals", label: t('sub.sales.approvals') },
            { key: "collections", href: "/sales?tab=collections", label: t('sub.sales.collections') }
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
          label: t('group.finance.analysis') || "재무 모니터링 & 분석",
          items: [
            { key: "dashboard", href: "/finance", label: t('sub.finance.dashboard') },
            { key: "analytics", href: "/finance/analytics", label: t('sub.finance.analytics') || '재무 손익 분석' },
            { key: "aging", href: "/finance/aging", label: t('sub.finance.aging') || '연체/Aging 리포트' },
            { key: "rental-aging", href: "/finance?tab=rental-aging", label: t('sub.finance.rental_aging') || '렌탈/채권 추적' }
          ]
        },
        {
          key: "fin-group-2",
          label: t('group.finance.ledger') || "전표 & 장부 관리",
          items: [
            { key: "expenses", href: "/finance?tab=expenses", label: t('sub.finance.expenses') || '지출 현황 (캘린더)' },
            { key: "general-ledger", href: "/finance/general-ledger", label: t('sub.finance.generalLedger') || t('sub.finance.ledger') || '총계정원장 (장부)' },
            { key: "journal-entries", href: "/finance/journal-entries", label: t('sub.finance.journalEntries') || t('sub.finance.journal') || '일반전표 보관/원장' }
          ]
        },
        {
          key: "fin-group-3",
          label: t('group.finance.banking') || "금융 & 세무/예산",
          items: [
            { key: "tax-finance", href: "/finance/tax-finance", label: t('sub.finance.taxFinance') || t('sub.finance.tax') || '금융/세무 통합관리' },
            { key: "bank", href: "/finance/bank", label: t('sub.finance.bank') || '은행 계좌 관리' },
            { key: "treasury", href: "/finance/treasury", label: t('sub.finance.treasury') || '자금 집행/입출금' },
            { key: "budget", href: "/finance?tab=budget", label: t('sub.finance.budget') || '예산 관리' },
            { key: "cards", href: "/finance?tab=cards", label: t('sub.finance.cards') || '법인카드 관리' },
            { key: "calculators", href: "/finance?tab=calculators", label: t('sub.finance.calculators') || '재무/세무 계산기' }
          ]
        }
      ]
    },
    {
      key: "hr",
      permissionKey: "canViewHR",
      label: t('mod.hr'),
      icon: Users,
      enabled: hasModule("hr"),
      groups: [
        {
          key: "hr-group-1",
          label: t('group.hr.attendance') || "인사 & 근태/급여",
          items: [
            { key: "dashboard", href: "/hr", label: t('sub.hr.dashboard') },
            { key: "attendance", href: "/hr?tab=attendance", label: t('sub.hr.attendance') },
            { key: "payroll", href: "/hr?tab=payroll", label: t('sub.hr.payroll') },
            { key: "leave", href: "/hr?tab=leave", label: t('sub.hr.leave') },
            { key: "insurances", href: "/hr/insurances", label: t('sub.hr.insurances') }
          ]
        },
        {
          key: "hr-group-2",
          label: t('group.hr.organization') || "조직 & 채용/계약",
          items: [
            { key: "staff", href: "/hr?tab=staff", label: t('sub.hr.staff') },
            { key: "recruiting", href: "/hr/recruiting", label: t('sub.hr.recruiting') },
            { key: "contracts", href: "/hr/contracts", label: t('sub.hr.contracts'), restricted: true, requiredRole: ["master", "admin", "hr_manager"] },
            { key: "evaluation", href: "/hr/evaluation", label: t('sub.hr.evaluation'), restricted: true, requiredRole: ["master", "admin", "director"] }
          ]
        },
        {
          key: "hr-group-3",
          label: t('group.hr.audit') || "감사 & 보안",
          items: [
            { key: "worm-audit", href: "/settings/compliance/worm", label: t('sub.hr.worm_audit') || 'WORM 감사 로그', restricted: true, requiredRole: ["master", "admin"] },
            { key: "recruiting-logs", href: "/hr/recruiting/logs", label: t('sub.hr.recruiting_logs') || '채용 이력 로그', restricted: true, requiredRole: ["master", "admin"] }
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
          key: "approval-group-1",
          label: t('group.approval.main') || "전자결재 라인",
          items: [
            { key: "main", href: "/approval", label: t('sub.approval.main') || t('sub.approval.dashboard') || '전자결재 문서함' },
            { key: "enterprise", href: "/approval/enterprise", label: t('sub.approval.enterprise') || '엔터프라이즈 전결' }
          ]
        }
      ]
    },
    {
      key: "collaboration",
      label: t('nav.collaboration') || '협업목록',
      icon: Building2,
      enabled: true,
      groups: [
        {
          key: "collab-group-1",
          label: t('group.collaboration.main') || "팀 협업 워크스페이스",
          items: [
            { key: "dashboard", href: "/collaboration", label: t('sub.collaboration.dashboard') },
            { key: "tasks", href: "/collaboration?tab=tasks", label: t('sub.collaboration.tasks') || 'Task 목록' },
            { key: "branches", href: "/collaboration?tab=branches", label: t('sub.collaboration.branches') || '지점별 업무 현황' },
            { key: "calendar", href: "/collaboration?tab=calendar", label: t('sub.collaboration.calendar') || '회사 달력' }
          ]
        }
      ]
    }
  ]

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
                    {processedGroups.map((group) => {
                      const isGroupExpanded = currentActiveGroup === group.key;
                      const hasActiveSub = group.items.some(item => isSubItemActive(item.href));

                      return (
                        <div key={group.key} className="space-y-1">
                          {/* 그룹 헤더 폴더 버튼 */}
                          <button
                            onClick={() => toggleGroup(mod.key, group.key)}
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

                          {/* 3단계: 그룹 내부 세부 메뉴 항목 */}
                          {isGroupExpanded && (
                            <div className="pl-3 space-y-1 py-0.5 border-l border-blue-200 dark:border-blue-900/50 ml-3">
                              {group.items.map((sub, sIdx) => {
                                const isActive = isSubItemActive(sub.href);

                                const handleSubClick = (e: React.MouseEvent) => {
                                  if ((sub as any).isLocked) {
                                    e.preventDefault();
                                    toast.error(t('msg.noMenuAccess'));
                                    return;
                                  }
                                  if (!hasModulePermission) {
                                    e.preventDefault();
                                    handleLockedMenuClick(sub.label);
                                    return;
                                  }
                                  onClose();
                                };

                                return (
                                  <Link
                                    key={sIdx}
                                    href={sub.href}
                                    prefetch={false}
                                    onClick={handleSubClick}
                                    className={`flex items-center justify-between text-xs py-1.5 px-3 rounded-md truncate transition-colors ${
                                      isActive
                                        ? "bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-300 font-bold shadow-2xs"
                                        : "text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 font-medium"
                                    } ${(sub as any).isLocked ? "opacity-50" : ""}`}
                                  >
                                    <span className="truncate">{sub.label}</span>
                                    {(sub as any).isLocked && <Lock className="w-3 h-3 text-neutral-400 shrink-0 ml-1.5" />}
                                  </Link>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {/* 커스텀 렌더링: 창고 모듈일 때 동적 창고 목록 주입 */}
                    {mod.key === 'warehouse' && (
                      <div className="pt-2 mt-2 border-t border-neutral-100 dark:border-neutral-800">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setIsListsExpanded(!isListsExpanded);
                          }}
                          className="flex items-center justify-between w-full px-3 py-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-400 transition-colors"
                        >
                          <span className="text-xs font-bold tracking-wider">{t('wh.individualLists')}</span>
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
                                      className="flex-1 px-2 py-1 text-xs border rounded focus:outline-none text-neutral-850 dark:text-white"
                                    />
                                    <button onClick={() => handleSaveListName(list.list_id)} className="p-1 text-blue-600 hover:bg-blue-100 rounded text-xs font-bold">{t('common.save')}</button>
                                  </div>
                                ) : (
                                  <>
                                    <Link 
                                      href={`/warehouse/lists/${list.list_id}`}
                                      prefetch={false}
                                      onClick={onClose}
                                      className={`flex-1 flex items-center text-sm py-1.5 px-3 rounded-lg truncate transition-colors ${
                                        pathname === `/warehouse/lists/${list.list_id}` 
                                          ? "bg-blue-50/70 text-blue-600 dark:bg-blue-900/10 font-bold" 
                                          : "text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200"
                                      }`}
                                    >
                                      <span className="text-xs opacity-70 font-normal mr-1.5 shrink-0">
                                        [{(list.branch_id === '본사' || list.branch_id === 'HQ') ? t('본사') : list.branch_id || t('공용')}]
                                      </span>
                                      <span className="truncate">{list.list_name}</span>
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
                              <p className="text-xs text-neutral-400 italic py-1 pl-3">{t('wh.noListsCreated')}</p>
                            )}

                            {hasListPermission && (
                              <button 
                                onClick={() => setIsCreateModalOpen(true)}
                                className="flex items-center gap-1.5 w-full pl-3 py-1.5 mt-1 text-xs font-bold text-blue-600 hover:text-blue-700 transition-colors"
                              >
                                <Plus className="w-3 h-3" />
                                <span>{t('wh.addWarehouse')}</span>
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
