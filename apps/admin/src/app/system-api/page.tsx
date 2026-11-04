'use client'

import React, { useState, useEffect } from 'react'
import { db } from '@/lib/firebase'
import { collection, doc, getDoc, setDoc, addDoc, serverTimestamp } from 'firebase/firestore'
import { Sliders, KeyRound, Thermometer, Truck, FileSpreadsheet, CreditCard, Banknote, ShieldAlert, ChevronDown, Camera } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/contexts/AuthContext'

// --- Reusable Module Card Component ---
const ModuleCard = ({
  title,
  id,
  enabled,
  setEnabled,
  submenus,
  isWide = false
}: {
  title: string
  id: string
  enabled: boolean
  setEnabled: (val: boolean) => void
  submenus: { label: string; state: boolean; setState: (val: boolean) => void }[]
  isWide?: boolean
}) => {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <div className={`bg-white/60 dark:bg-neutral-900/60 backdrop-blur-xl p-5 rounded-2xl border border-white/40 dark:border-neutral-700/50 shadow-[0_8px_30px_rgb(0,0,0,0.04)] dark:shadow-[0_8px_30px_rgb(0,0,0,0.2)] transition-all duration-300 hover:shadow-[0_8px_30px_rgb(0,0,0,0.08)] ${isWide ? 'md:col-span-2' : ''} flex flex-col`}>
      <div className="flex items-center justify-between pb-3 border-b border-neutral-200/50 dark:border-neutral-700/50">
        <div>
          <h3 className="font-bold text-neutral-900 dark:text-white text-base">{title}</h3>
          <p className="text-xs text-neutral-500">{id}</p>
        </div>
        <label htmlFor={`toggle-module-${id}`} className="relative inline-flex items-center cursor-pointer">
          <input id={`toggle-module-${id}`} type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="sr-only peer" />
          <div className="w-11 h-6 bg-neutral-200/80 dark:bg-neutral-700/80 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-neutral-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-neutral-500 peer-checked:bg-blue-600/90 shadow-inner"></div>
        </label>
      </div>
      
      <div className={`mt-4 flex-1 transition-opacity duration-200 ${!enabled ? 'opacity-40 pointer-events-none' : ''}`}>
        <button 
          onClick={() => setIsOpen(!isOpen)}
          className="w-full flex items-center justify-between py-2 px-3 rounded-lg bg-white/40 dark:bg-neutral-800/40 hover:bg-white/60 dark:hover:bg-neutral-800/60 transition-colors border border-transparent hover:border-neutral-200/50 dark:hover:border-neutral-700/50"
        >
          <span className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider block">세부 메뉴 제어</span>
          <ChevronDown className={`w-4 h-4 text-neutral-400 transition-transform duration-300 ${isOpen ? 'rotate-180' : ''}`} />
        </button>
        
        <div className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 overflow-hidden transition-all duration-300 ease-in-out ${isOpen ? 'mt-3 opacity-100 max-h-[500px]' : 'max-h-0 opacity-0'}`}>
          {submenus.map((sub, idx) => (
            <div key={idx} className="flex items-center justify-between text-xs bg-white/80 dark:bg-neutral-900/80 backdrop-blur-md border border-neutral-200/60 dark:border-neutral-700/60 hover:border-blue-300 dark:hover:border-blue-500/50 transition-colors p-2.5 rounded-xl shadow-sm">
              <span className="text-neutral-700 dark:text-neutral-300 font-medium">{sub.label}</span>
              <input type="checkbox" disabled={!enabled} checked={sub.state} onChange={(e) => sub.setState(e.target.checked)} className="rounded text-blue-600 focus:ring-blue-500 w-4 h-4 cursor-pointer bg-white/50 dark:bg-neutral-800/50 border-neutral-300 dark:border-neutral-600" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
import { useSystemApi } from '@/hooks/useSystemApi'
import AdminApiKeysSection from '@/components/settings/AdminApiKeysSection'
import KillSwitchPanel from '@/components/system/KillSwitchPanel'
import CodefSettingsPanel from '@/components/system/CodefSettingsPanel'
import IntegrationLimitsPanel from '@/components/system/IntegrationLimitsPanel'
import ParcelProviderCard from '@/components/system/ParcelProviderCard'
import { EdiRelayCard } from '@/components/system/EdiRelayCard'
import DocAiKeyCard from '@/components/system/DocAiKeyCard'

export default function SystemApiPage() {
  const { appUser, loading } = useAuth()
  const apiState = useSystemApi()
  
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center text-neutral-500 p-8">인증 정보를 확인하는 중입니다...</div>
      </div>
    )
  }

  if (!appUser || appUser.role !== 'admin' || appUser.permission_level !== 99) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center text-red-500 p-8">접근 권한이 없습니다. 최고관리자만 접근 가능합니다.</div>
      </div>
    )
  }
  
  const TABS = [
    { id: "menus", label: "시스템 메뉴 제어" },
    { id: "global_apis", label: "글로벌 공용 API 관리" },
    { id: "dashboard_apis", label: "대시보드 API 관리" },
  ]

  // Destructure everything for the UI
  const {
    currentTab, handleTabChange,
    menuWarehouseEnabled, setMenuWarehouseEnabled,
    menuFinanceEnabled, setMenuFinanceEnabled,
    menuSalesEnabled, setMenuSalesEnabled,
    menuProductionEnabled, setMenuProductionEnabled,
    menuHrEnabled, setMenuHrEnabled,
    menuApprovalEnabled, setMenuApprovalEnabled,
    menuScmEnabled, setMenuScmEnabled,
    menuCollaborationEnabled, setMenuCollaborationEnabled,
    isSavingMenus, setIsSavingMenus,
    subWarehouseDashboard, setSubWarehouseDashboard,
    subWarehouseListsMaster, setSubWarehouseListsMaster,
    subWarehouseShorts, setSubWarehouseShorts,
    subWarehouseTransactions, setSubWarehouseTransactions,
    subWarehouseTransfer, setSubWarehouseTransfer,
    subWarehouseClients, setSubWarehouseClients,
    subFinanceExpenses, setSubFinanceExpenses,
    subFinanceAging, setSubFinanceAging,
    subFinanceAnalytics, setSubFinanceAnalytics,
    subFinanceBank, setSubFinanceBank,
    subFinanceLedger, setSubFinanceLedger,
    subFinanceJournal, setSubFinanceJournal,
    subFinanceJournalEntries, setSubFinanceJournalEntries,
    subFinanceTax, setSubFinanceTax,
    subFinanceTreasury, setSubFinanceTreasury,
    subSalesReceipt, setSubSalesReceipt,
    subSalesRegister, setSubSalesRegister,
    subSalesOrders, setSubSalesOrders,
    subSalesApprovals, setSubSalesApprovals,
    subSalesApproved, setSubSalesApproved,
    subSalesCollections, setSubSalesCollections,
    subProductionStatus, setSubProductionStatus,
    subProductionMps, setSubProductionMps,
    subProductionRouting, setSubProductionRouting,
    subProductionBom, setSubProductionBom,
    subProductionOrders, setSubProductionOrders,
    subProductionEquipment, setSubProductionEquipment,
    subProductionQc, setSubProductionQc,
    subProductionShifts, setSubProductionShifts,
    subProductionMrp, setSubProductionMrp,
    subProductionShadow, setSubProductionShadow,
    subHrDashboard, setSubHrDashboard,
    subHrAttendance, setSubHrAttendance,
    subHrPayroll, setSubHrPayroll,
    subHrLeave, setSubHrLeave,
    subHrStaff, setSubHrStaff,
    subHrRecruiting, setSubHrRecruiting,
    subHrContracts, setSubHrContracts,
    subHrEvaluation, setSubHrEvaluation,
    subHrInsurances, setSubHrInsurances,
    subHrWormAudit, setSubHrWormAudit,
    subApprovalHome, setSubApprovalHome,
    subApprovalMine, setSubApprovalMine,
    subApprovalPending, setSubApprovalPending,
    subApprovalEnterprise, setSubApprovalEnterprise,
    subScmDashboard, setSubScmDashboard,
    subScmPurchase, setSubScmPurchase,
    subScmSalesOrders, setSubScmSalesOrders,
    subScmEstimates, setSubScmEstimates,
    subScmInbound, setSubScmInbound,
    subScmPipeline, setSubScmPipeline,
    subScmShipments, setSubScmShipments,
    subScmReturns, setSubScmReturns,
    subScmAudit, setSubScmAudit,
    subScmClaims, setSubScmClaims,
    subScmTrade, setSubScmTrade,
    subCollabDashboard, setSubCollabDashboard,
    subCollabMeetings, setSubCollabMeetings,
    subCollabNotice, setSubCollabNotice,
    apiWeatherEnabled, setApiWeatherEnabled,
    apiWeatherKey, setApiWeatherKey,
    apiTrackingEnabled, setApiTrackingEnabled,
    apiTrackingKey, setApiTrackingKey,
    apiTaxInvoiceEnabled, setApiTaxInvoiceEnabled,
    apiPopbillId, setApiPopbillId,
    apiPopbillAuthKey, setApiPopbillAuthKey,
    apiCardEnabled, setApiCardEnabled,
    apiCodefCardClientId, setApiCodefCardClientId,
    apiCodefCardClientSecret, setApiCodefCardClientSecret,
    apiBankEnabled, setApiBankEnabled,
    apiCodefBankClientId, setApiCodefBankClientId,
    apiCodefBankClientSecret, setApiCodefBankClientSecret,
    apiOcrEnabled, setApiOcrEnabled,
    apiOpenAiKey, setApiOpenAiKey,
    apiUpstageKey, setApiUpstageKey,
    apiGeminiKey, setApiGeminiKey,
    apiActiveOcrProvider, setApiActiveOcrProvider,
    isSavingGlobalApis, setIsSavingGlobalApis,

    handleSaveGlobalMenus,
    handleSaveGlobalApis,
    
    geminiKeys, setGeminiKeys,
    weatherKey, setWeatherKey,
    storedGeminiKeyCount,
    storedWeatherKeySaved,
    clearGeminiKeys,
    isSavingDashboardApis, handleSaveDashboardApis,
    isFetchingMenus, isFetchingGlobalApis, isFetchingDashboardApis
  } = apiState;

  return (
    <main className="p-6 space-y-6 max-w-7xl mx-auto font-sans relative">
      <div className="absolute inset-0 -z-10 bg-gradient-to-br from-blue-50/50 via-white to-purple-50/50 dark:from-neutral-900 dark:via-neutral-950 dark:to-neutral-900 rounded-3xl blur-3xl opacity-50"></div>

      <div className="flex items-center gap-3 relative z-10">
        <div className="p-2.5 bg-white/60 dark:bg-neutral-800/60 backdrop-blur-xl border border-white/40 dark:border-neutral-700/50 text-blue-600 dark:text-blue-400 rounded-2xl shadow-sm">
          <Sliders className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-white tracking-tight">시스템 & API 관리</h1>
          <p className="text-xs text-neutral-500 mt-1">글로벌 시스템 모듈 활성화 상태와 공용 API 연동 및 일괄 ON/OFF 설정을 관리합니다.</p>
        </div>
      </div>

      <div className="flex flex-col md:flex-row gap-8 mt-8">
        <aside className="w-full md:w-64 shrink-0">
          <div className="bg-white/60 dark:bg-neutral-800/60 backdrop-blur-xl border border-white/40 dark:border-neutral-700/50 rounded-3xl p-3 shadow-lg shadow-blue-900/5 dark:shadow-black/20 sticky top-24">
            <nav className="flex flex-col gap-1.5">
              {TABS.map((tab) => {
                const isActive = currentTab === tab.id
                return (
                  <button
                    key={tab.id}
                    onClick={() => handleTabChange(tab.id)}
                    className={`w-full text-left px-4 py-3 rounded-2xl transition-all duration-300 flex items-center justify-between group ${
                      isActive 
                      ? 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 font-bold shadow-md' 
                      : 'text-neutral-600 dark:text-neutral-400 hover:bg-white/80 dark:hover:bg-neutral-700/50 hover:text-neutral-900 dark:hover:text-white'
                    }`}
                  >
                    <span className="text-sm tracking-tight">{tab.label}</span>
                  </button>
                )
              })}
            </nav>
          </div>
        </aside>

        <div className="flex-1 min-w-0 pb-20">
          {currentTab === 'menus' && isFetchingMenus && (
            <div className="animate-pulse space-y-6">
              <div className="h-64 bg-white/40 dark:bg-neutral-900/40 rounded-3xl w-full"></div>
              <div className="h-64 bg-white/40 dark:bg-neutral-900/40 rounded-3xl w-full"></div>
            </div>
          )}
          {currentTab === 'menus' && !isFetchingMenus && (
            <div className="animate-in fade-in duration-300">
              {/* 1. 글로벌 시스템 메뉴 온오프 */}
      <section className="bg-white/40 dark:bg-neutral-900/40 backdrop-blur-2xl p-6 rounded-3xl border border-white/60 dark:border-neutral-700/40 shadow-xl shadow-blue-900/5 dark:shadow-black/20 space-y-6 relative z-10">
        <div>
          <h2 className="text-lg font-bold text-neutral-900 dark:text-white flex items-center gap-2">
            시스템 메뉴 활성화 및 개발 모드 제어 (글로벌)
          </h2>
          <p className="text-xs text-neutral-500 mt-1">비활성화(OFF) 처리된 대메뉴나 세부내역은 모든 고객사의 사이드바에서 실시간으로 즉시 숨겨집니다.</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
          <ModuleCard
            title="스마트 창고 & 재고"
            id="warehouse"
            enabled={menuWarehouseEnabled}
            setEnabled={setMenuWarehouseEnabled}
            submenus={[
              { label: "재고 대시보드", state: subWarehouseDashboard, setState: setSubWarehouseDashboard },
              { label: "전체 재고 목록", state: subWarehouseListsMaster, setState: setSubWarehouseListsMaster },
              { label: "재고 부족 리포트", state: subWarehouseShorts, setState: setSubWarehouseShorts },
              { label: "입출고 내역", state: subWarehouseTransactions, setState: setSubWarehouseTransactions },
              { label: "지점 간 재고이동", state: subWarehouseTransfer, setState: setSubWarehouseTransfer },
              { label: "거래처 관리", state: subWarehouseClients, setState: setSubWarehouseClients },
            ]}
          />
          <ModuleCard
            title="스마트 SCM & 물류"
            id="scm"
            enabled={menuScmEnabled}
            setEnabled={setMenuScmEnabled}
            submenus={[
              { label: "물류 대시보드", state: subScmDashboard, setState: setSubScmDashboard },
              { label: "발주/매입 관리", state: subScmPurchase, setState: setSubScmPurchase },
              { label: "수주/매출 관리", state: subScmSalesOrders, setState: setSubScmSalesOrders },
              { label: "견적서 관리", state: subScmEstimates, setState: setSubScmEstimates },
              { label: "입고 및 검수", state: subScmInbound, setState: setSubScmInbound },
              { label: "파이프라인 현황", state: subScmPipeline, setState: setSubScmPipeline },
              { label: "출하 및 배송추적", state: subScmShipments, setState: setSubScmShipments },
              { label: "반품/회수 심사", state: subScmReturns, setState: setSubScmReturns },
              { label: "재고 실사/조정", state: subScmAudit, setState: setSubScmAudit },
              { label: "품질 하자 클레임", state: subScmClaims, setState: setSubScmClaims },
              { label: "무역/통관 (L/C)", state: subScmTrade, setState: setSubScmTrade },
            ]}
          />
          <ModuleCard
            title="생산 & 다단계 BOM"
            id="production"
            enabled={menuProductionEnabled}
            setEnabled={setMenuProductionEnabled}
            submenus={[
              { label: "생산 현황", state: subProductionStatus, setState: setSubProductionStatus },
              { label: "주생산계획 (MPS)", state: subProductionMps, setState: setSubProductionMps },
              { label: "공정 공수 (Routing)", state: subProductionRouting, setState: setSubProductionRouting },
              { label: "BOM 목록", state: subProductionBom, setState: setSubProductionBom },
              { label: "생산지시 현황", state: subProductionOrders, setState: setSubProductionOrders },
              { label: "설비 ․ 예지보전", state: subProductionEquipment, setState: setSubProductionEquipment },
              { label: "품질검사 (QC)", state: subProductionQc, setState: setSubProductionQc },
              { label: "교대근무 관리", state: subProductionShifts, setState: setSubProductionShifts },
              { label: "자재소요량 (MRP)", state: subProductionMrp, setState: setSubProductionMrp },
              { label: "그림자 장부 검증", state: subProductionShadow, setState: setSubProductionShadow },
            ]}
          />
          <ModuleCard
            title="영업 & 구매 사이클"
            id="sales"
            enabled={menuSalesEnabled}
            setEnabled={setMenuSalesEnabled}
            submenus={[
              { label: "영업 대시보드", state: subSalesReceipt, setState: setSubSalesReceipt },
              { label: "수주/발주 등록", state: subSalesRegister, setState: setSubSalesRegister },
              { label: "주문서 현황", state: subSalesOrders, setState: setSubSalesOrders },
              { label: "발주 결재함", state: subSalesApprovals, setState: setSubSalesApprovals },
              { label: "수금 관리", state: subSalesCollections, setState: setSubSalesCollections },
            ]}
          />
          <ModuleCard
            title="스마트 회계 & 자금"
            id="finance"
            enabled={menuFinanceEnabled}
            setEnabled={setMenuFinanceEnabled}
            submenus={[
              { label: "지출 현황 (캘린더)", state: subFinanceExpenses, setState: setSubFinanceExpenses },
              { label: "연체/Aging 리포트", state: subFinanceAging, setState: setSubFinanceAging },
              { label: "재무 손익 분석", state: subFinanceAnalytics, setState: setSubFinanceAnalytics },
              { label: "은행 계좌 관리", state: subFinanceBank, setState: setSubFinanceBank },
              { label: "총계정원장 (장부)", state: subFinanceLedger, setState: setSubFinanceLedger },
              { label: "일반전표 관리", state: subFinanceJournal, setState: setSubFinanceJournal },
              { label: "전표 보관/원장", state: subFinanceJournalEntries, setState: setSubFinanceJournalEntries },
              { label: "금융/세무 통합관리", state: subFinanceTax, setState: setSubFinanceTax },
              { label: "자금 집행/입출금", state: subFinanceTreasury, setState: setSubFinanceTreasury },
            ]}
          />
          <ModuleCard
            title="인사 마스터 & 급여대장"
            id="hr"
            enabled={menuHrEnabled}
            setEnabled={setMenuHrEnabled}
            submenus={[
              { label: "인사 대시보드", state: subHrDashboard, setState: setSubHrDashboard },
              { label: "근태 기록", state: subHrAttendance, setState: setSubHrAttendance },
              { label: "급여 명세", state: subHrPayroll, setState: setSubHrPayroll },
              { label: "연차 및 휴가", state: subHrLeave, setState: setSubHrLeave },
              { label: "임직원 권한", state: subHrStaff, setState: setSubHrStaff },
              { label: "채용교육 컴플라이언스", state: subHrRecruiting, setState: setSubHrRecruiting },
              { label: "근로계약서", state: subHrContracts, setState: setSubHrContracts },
              { label: "인사 평가", state: subHrEvaluation, setState: setSubHrEvaluation },
              { label: "4대 보험", state: subHrInsurances, setState: setSubHrInsurances },
              { label: "WORM 감사 로그", state: subHrWormAudit, setState: setSubHrWormAudit },
            ]}
          />
          <ModuleCard
            title="스마트 결재 라인 (다목적 전자결재)"
            id="approval"
            enabled={menuApprovalEnabled}
            setEnabled={setMenuApprovalEnabled}
            submenus={[
              { label: "전자결재 홈", state: subApprovalHome, setState: setSubApprovalHome },
              { label: "내 결재 문서", state: subApprovalMine, setState: setSubApprovalMine },
              { label: "결재 대기함", state: subApprovalPending, setState: setSubApprovalPending },
              { label: "엔터프라이즈 전결", state: subApprovalEnterprise, setState: setSubApprovalEnterprise },
            ]}
          />
          <ModuleCard
            title="팀 협업목록"
            id="collaboration"
            enabled={menuCollaborationEnabled}
            setEnabled={setMenuCollaborationEnabled}
            submenus={[
              { label: "협업 대시보드", state: subCollabDashboard, setState: setSubCollabDashboard },
              { label: "온라인 회의 (AI)", state: subCollabMeetings, setState: setSubCollabMeetings },
              { label: "전사 캘린더 & 공지", state: subCollabNotice, setState: setSubCollabNotice },
            ]}
          />
        </div>

        <div className="mt-6 flex justify-end">
          <button
            onClick={handleSaveGlobalMenus}
            disabled={isSavingMenus}
            className="px-6 py-3 bg-blue-600/90 hover:bg-blue-600 text-white font-bold rounded-xl transition-all shadow-[0_4px_14px_0_rgb(37,99,235,0.39)] hover:shadow-[0_6px_20px_rgba(37,99,235,0.23)] text-xs backdrop-blur-md"
          >
            {isSavingMenus ? "메뉴 설정 저장 중..." : "글로벌 메뉴 및 세부내역 설정 저장"}
          </button>
        </div>
      </section>
            </div>
          )}

          {currentTab === 'global_apis' && isFetchingGlobalApis && (
            <div className="animate-pulse space-y-6">
              <div className="h-64 bg-white/40 dark:bg-neutral-900/40 rounded-3xl w-full"></div>
              <div className="h-64 bg-white/40 dark:bg-neutral-900/40 rounded-3xl w-full"></div>
            </div>
          )}
          {currentTab === 'global_apis' && !isFetchingGlobalApis && (
            <div className="animate-in fade-in duration-300 space-y-6">
              <KillSwitchPanel />

      {/* 2. 글로벌 공용 API 키 관리 */}
      <section className="bg-white/40 dark:bg-neutral-900/40 backdrop-blur-2xl p-6 rounded-3xl border border-white/60 dark:border-neutral-700/40 shadow-xl shadow-blue-900/5 dark:shadow-black/20 space-y-6 relative z-10">
        <div>
          <h2 className="text-lg font-bold text-neutral-900 dark:text-white flex items-center gap-2">
            글로벌 공용 API Key 통합 관리
          </h2>
          <p className="text-xs text-neutral-500 mt-1">공통으로 사용되는 외부 API 인증키를 설정합니다. 비활성화 시 모든 고객사에서 해당 기능 연동이 중단됩니다.</p>
        </div>

        <div className="space-y-4">
          {/* 날씨 API */}
          <div className="bg-white/60 dark:bg-neutral-900/60 backdrop-blur-xl p-5 rounded-2xl border border-white/40 dark:border-neutral-700/50 shadow-sm flex flex-col md:flex-row md:items-center gap-4 transition-all duration-300 hover:shadow-md">
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-1">
                <Thermometer className="w-4 h-4 text-orange-500" />
                <h3 className="font-bold text-neutral-900 dark:text-white text-sm">OpenWeatherMap 날씨 API</h3>
              </div>
              <p className="text-xs text-neutral-500">대시보드 위젯용 날씨 정보 조회키 (Global Shared)</p>
            </div>
            <div className="flex items-center gap-3 flex-1">
              <div className="relative flex-1">
                <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
                <input
                  type="password"
                  placeholder="API Key 입력"
                  value={apiWeatherKey}
                  onChange={(e) => setApiWeatherKey(e.target.value)}
                  className="w-full bg-white/50 dark:bg-neutral-800/50 border border-neutral-200/50 dark:border-neutral-700/50 rounded-xl py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50 dark:text-white transition-all shadow-inner"
                />
              </div>
              <label htmlFor="toggle-api-weather" className="relative inline-flex items-center cursor-pointer">
                <input id="toggle-api-weather" type="checkbox" checked={apiWeatherEnabled} onChange={(e) => setApiWeatherEnabled(e.target.checked)} className="sr-only peer" />
                <div className="w-11 h-6 bg-neutral-200/80 dark:bg-neutral-700/80 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-neutral-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-neutral-500 peer-checked:bg-blue-600/90 shadow-inner"></div>
              </label>
            </div>
          </div>

          {/* 택배 배송조회 API */}
          <div className="bg-white/60 dark:bg-neutral-900/60 backdrop-blur-xl p-5 rounded-2xl border border-white/40 dark:border-neutral-700/50 shadow-sm flex flex-col md:flex-row md:items-center gap-4 transition-all duration-300 hover:shadow-md">
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-1">
                <Truck className="w-4 h-4 text-blue-500" />
                <h3 className="font-bold text-neutral-900 dark:text-white text-sm">택배 배송조회 API</h3>
              </div>
              <p className="text-xs text-neutral-500">SCM 모듈의 운송장 조회 및 자동 입고처리에 사용</p>
            </div>
            <div className="flex items-center gap-3 flex-1">
              <div className="relative flex-1">
                <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
                <input
                  type="password"
                  placeholder="API Key 입력"
                  value={apiTrackingKey}
                  onChange={(e) => setApiTrackingKey(e.target.value)}
                  className="w-full bg-white/50 dark:bg-neutral-800/50 border border-neutral-200/50 dark:border-neutral-700/50 rounded-xl py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50 dark:text-white transition-all shadow-inner"
                />
              </div>
              <label htmlFor="toggle-api-tracking" className="relative inline-flex items-center cursor-pointer">
                <input id="toggle-api-tracking" type="checkbox" checked={apiTrackingEnabled} onChange={(e) => setApiTrackingEnabled(e.target.checked)} className="sr-only peer" />
                <div className="w-11 h-6 bg-neutral-200/80 dark:bg-neutral-700/80 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-neutral-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-neutral-500 peer-checked:bg-blue-600/90 shadow-inner"></div>
              </label>
            </div>
          </div>

          {/* 팝빌 세금계산서 */}
          <div className="bg-white/60 dark:bg-neutral-900/60 backdrop-blur-xl p-5 rounded-2xl border border-white/40 dark:border-neutral-700/50 shadow-sm flex flex-col md:flex-row md:items-start gap-4 transition-all duration-300 hover:shadow-md">
            <div className="flex-1 mt-1">
              <div className="flex items-center gap-2 mb-1">
                <FileSpreadsheet className="w-4 h-4 text-emerald-500" />
                <h3 className="font-bold text-neutral-900 dark:text-white text-sm">Popbill 세금계산서 발행 API</h3>
              </div>
              <p className="text-xs text-neutral-500">회계/영업 모듈의 홈택스 전자세금계산서 연동</p>
            </div>
            <div className="flex flex-col gap-3 flex-1">
              <div className="flex items-center gap-3">
                <div className="relative flex-1">
                  <input
                    type="text"
                    placeholder="Popbill Link ID"
                    value={apiPopbillId}
                    onChange={(e) => setApiPopbillId(e.target.value)}
                    className="w-full bg-white/50 dark:bg-neutral-800/50 border border-neutral-200/50 dark:border-neutral-700/50 rounded-xl py-2 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50 dark:text-white transition-all shadow-inner"
                  />
                </div>
                <label htmlFor="toggle-api-tax-invoice" className="relative inline-flex items-center cursor-pointer">
                  <input id="toggle-api-tax-invoice" type="checkbox" checked={apiTaxInvoiceEnabled} onChange={(e) => setApiTaxInvoiceEnabled(e.target.checked)} className="sr-only peer" />
                  <div className="w-11 h-6 bg-neutral-200/80 dark:bg-neutral-700/80 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-neutral-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-neutral-500 peer-checked:bg-blue-600/90 shadow-inner"></div>
                </label>
              </div>
              <div className="relative">
                <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
                <input
                  type="password"
                  placeholder="Secret Key"
                  value={apiPopbillAuthKey}
                  onChange={(e) => setApiPopbillAuthKey(e.target.value)}
                  className="w-full bg-white/50 dark:bg-neutral-800/50 border border-neutral-200/50 dark:border-neutral-700/50 rounded-xl py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50 dark:text-white transition-all shadow-inner"
                />
              </div>
            </div>
          </div>

          {/* 법인카드 연동 */}
          <div className="bg-white/60 dark:bg-neutral-900/60 backdrop-blur-xl p-5 rounded-2xl border border-white/40 dark:border-neutral-700/50 shadow-sm flex flex-col md:flex-row md:items-start gap-4 transition-all duration-300 hover:shadow-md">
            <div className="flex-1 mt-1">
              <div className="flex items-center gap-2 mb-1">
                <CreditCard className="w-4 h-4 text-indigo-500" />
                <h3 className="font-bold text-neutral-900 dark:text-white text-sm">CODEF 법인카드 내역 API</h3>
              </div>
              <p className="text-xs text-neutral-500">국내 전 카드사 법인카드 승인내역 자동 수집 연동키</p>
            </div>
            <div className="flex flex-col gap-3 flex-1">
              <div className="flex items-center gap-3">
                <div className="relative flex-1">
                  <input
                    type="text"
                    placeholder="Client ID"
                    value={apiCodefCardClientId}
                    onChange={(e) => setApiCodefCardClientId(e.target.value)}
                    className="w-full bg-white/50 dark:bg-neutral-800/50 border border-neutral-200/50 dark:border-neutral-700/50 rounded-xl py-2 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50 dark:text-white transition-all shadow-inner"
                  />
                </div>
                <label htmlFor="toggle-api-card" className="relative inline-flex items-center cursor-pointer">
                  <input id="toggle-api-card" type="checkbox" checked={apiCardEnabled} onChange={(e) => setApiCardEnabled(e.target.checked)} className="sr-only peer" />
                  <div className="w-11 h-6 bg-neutral-200/80 dark:bg-neutral-700/80 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-neutral-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-neutral-500 peer-checked:bg-blue-600/90 shadow-inner"></div>
                </label>
              </div>
              <div className="relative">
                <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
                <input
                  type="password"
                  placeholder="Client Secret"
                  value={apiCodefCardClientSecret}
                  onChange={(e) => setApiCodefCardClientSecret(e.target.value)}
                  className="w-full bg-white/50 dark:bg-neutral-800/50 border border-neutral-200/50 dark:border-neutral-700/50 rounded-xl py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50 dark:text-white transition-all shadow-inner"
                />
              </div>
            </div>
          </div>

          {/* 은행계좌 연동 */}
          <div className="bg-white/60 dark:bg-neutral-900/60 backdrop-blur-xl p-5 rounded-2xl border border-white/40 dark:border-neutral-700/50 shadow-sm flex flex-col md:flex-row md:items-start gap-4 transition-all duration-300 hover:shadow-md">
            <div className="flex-1 mt-1">
              <div className="flex items-center gap-2 mb-1">
                <Banknote className="w-4 h-4 text-blue-500" />
                <h3 className="font-bold text-neutral-900 dark:text-white text-sm">CODEF 은행계좌 거래내역 API</h3>
              </div>
              <p className="text-xs text-neutral-500">전 은행 계좌 입출금 및 잔액 실시간 스크래핑 연동키</p>
            </div>
            <div className="flex flex-col gap-3 flex-1">
              <div className="flex items-center gap-3">
                <div className="relative flex-1">
                  <input
                    type="text"
                    placeholder="Client ID"
                    value={apiCodefBankClientId}
                    onChange={(e) => setApiCodefBankClientId(e.target.value)}
                    className="w-full bg-white/50 dark:bg-neutral-800/50 border border-neutral-200/50 dark:border-neutral-700/50 rounded-xl py-2 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50 dark:text-white transition-all shadow-inner"
                  />
                </div>
                <label htmlFor="toggle-api-bank" className="relative inline-flex items-center cursor-pointer">
                  <input id="toggle-api-bank" type="checkbox" checked={apiBankEnabled} onChange={(e) => setApiBankEnabled(e.target.checked)} className="sr-only peer" />
                  <div className="w-11 h-6 bg-neutral-200/80 dark:bg-neutral-700/80 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-neutral-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-neutral-500 peer-checked:bg-blue-600/90 shadow-inner"></div>
                </label>
              </div>
              <div className="relative">
                <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
                <input
                  type="password"
                  placeholder="Client Secret"
                  value={apiCodefBankClientSecret}
                  onChange={(e) => setApiCodefBankClientSecret(e.target.value)}
                  className="w-full bg-white/50 dark:bg-neutral-800/50 border border-neutral-200/50 dark:border-neutral-700/50 rounded-xl py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50 dark:text-white transition-all shadow-inner"
                />
              </div>
            </div>
          </div>

          {/* 카메라 AI 영수증 연동 */}
          <div className="relative bg-white/60 dark:bg-neutral-900/60 backdrop-blur-xl p-5 md:pt-10 rounded-2xl border border-white/40 dark:border-neutral-700/50 shadow-sm flex flex-col md:flex-row md:items-start gap-4 transition-all duration-300 hover:shadow-md">
            
            {/* 마스터 온오프 토글 (우측 상단 고정) */}
            <div className="absolute top-4 right-5 flex items-center gap-2">
              <span className="text-xs font-bold text-neutral-500">OCR 기능 활성화</span>
              <label htmlFor="toggle-api-ocr" className="relative inline-flex items-center cursor-pointer">
                <input id="toggle-api-ocr" type="checkbox" checked={apiOcrEnabled} onChange={(e) => setApiOcrEnabled(e.target.checked)} className="sr-only peer" />
                <div className="w-11 h-6 bg-neutral-200/80 dark:bg-neutral-700/80 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-neutral-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-neutral-500 peer-checked:bg-blue-600/90 shadow-inner"></div>
              </label>
            </div>

            <div className="flex-1 mt-1">
              <div className="flex items-center gap-2 mb-1">
                <Camera className="w-4 h-4 text-rose-500" />
                <h3 className="font-bold text-neutral-900 dark:text-white text-sm">통합 AI & OCR 관리 센터 (OpenAI / Upstage / Gemini)</h3>
              </div>
              <p className="text-xs text-neutral-500">Vercel AI SDK 기반 3대 핵심 LLM 동적 라우팅 설정</p>
              
              <div className="mt-3 bg-white/50 dark:bg-neutral-800/50 rounded-lg p-1.5 inline-flex border border-neutral-200/50 dark:border-neutral-700/50 flex-wrap gap-1">
                <button
                  onClick={() => setApiActiveOcrProvider('openai')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all ${
                    apiActiveOcrProvider === 'openai' 
                      ? 'bg-white dark:bg-neutral-700 text-neutral-900 dark:text-white shadow-sm' 
                      : 'text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
                  }`}
                >
                  OpenAI Vision
                </button>
                <button
                  onClick={() => setApiActiveOcrProvider('upstage')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all ${
                    apiActiveOcrProvider === 'upstage' 
                      ? 'bg-white dark:bg-neutral-700 text-neutral-900 dark:text-white shadow-sm' 
                      : 'text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
                  }`}
                >
                  Upstage
                </button>
                <button
                  onClick={() => setApiActiveOcrProvider('gemini')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all ${
                    apiActiveOcrProvider === 'gemini' 
                      ? 'bg-white dark:bg-neutral-700 text-neutral-900 dark:text-white shadow-sm' 
                      : 'text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
                  }`}
                >
                  Google Gemini
                </button>
              </div>
            </div>
            
            <div className="flex flex-col gap-3 flex-1 relative">
              {apiActiveOcrProvider === 'openai' && (
                <div className="relative mt-2">
                  <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
                  <input
                    type="password"
                    placeholder="OpenAI API Key (sk-...)"
                    value={apiOpenAiKey}
                    onChange={(e) => setApiOpenAiKey(e.target.value)}
                    className="w-full bg-white/50 dark:bg-neutral-800/50 border border-neutral-200/50 dark:border-neutral-700/50 rounded-xl py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50 dark:text-white transition-all shadow-inner"
                  />
                </div>
              )}
              {apiActiveOcrProvider === 'upstage' && (
                <div className="relative mt-2">
                  <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
                  <input
                    type="password"
                    placeholder="Upstage API Key (up-...)"
                    value={apiUpstageKey}
                    onChange={(e) => setApiUpstageKey(e.target.value)}
                    className="w-full bg-white/50 dark:bg-neutral-800/50 border border-neutral-200/50 dark:border-neutral-700/50 rounded-xl py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50 dark:text-white transition-all shadow-inner"
                  />
                </div>
              )}
              {apiActiveOcrProvider === 'gemini' && (
                <div className="relative mt-2">
                  <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
                  <input
                    type="password"
                    placeholder="Gemini API Key (AIza...)"
                    value={apiGeminiKey}
                    onChange={(e) => setApiGeminiKey(e.target.value)}
                    className="w-full bg-white/50 dark:bg-neutral-800/50 border border-neutral-200/50 dark:border-neutral-700/50 rounded-xl py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50 dark:text-white transition-all shadow-inner"
                  />
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="mt-6 flex justify-end">
          <button
            onClick={handleSaveGlobalApis}
            disabled={isSavingGlobalApis}
            className="px-6 py-3 bg-blue-600/90 hover:bg-blue-600 text-white font-bold rounded-xl transition-all shadow-[0_4px_14px_0_rgb(37,99,235,0.39)] hover:shadow-[0_6px_20px_rgba(37,99,235,0.23)] text-xs backdrop-blur-md"
          >
            {isSavingGlobalApis ? "API 키 저장 중..." : "글로벌 API 키 설정 저장"}
          </button>
        </div>
      </section>

      <CodefSettingsPanel />
      <IntegrationLimitsPanel />
      <ParcelProviderCard />
      <EdiRelayCard />
      <DocAiKeyCard />
    </div>
  )}

          {currentTab === 'dashboard_apis' && isFetchingDashboardApis && (
            <div className="animate-pulse space-y-6">
              <div className="h-48 bg-white/40 dark:bg-neutral-900/40 rounded-3xl w-full"></div>
            </div>
          )}
          {currentTab === 'dashboard_apis' && !isFetchingDashboardApis && (
            <div className="animate-in fade-in duration-300">
              <AdminApiKeysSection
                geminiKeys={geminiKeys}
                setGeminiKeys={setGeminiKeys}
                weatherKey={weatherKey}
                setWeatherKey={setWeatherKey}
                isSavingApiKeys={isSavingDashboardApis}
                handleSaveApiKeys={handleSaveDashboardApis}
                storedGeminiKeyCount={storedGeminiKeyCount}
                storedWeatherKeySaved={storedWeatherKeySaved}
                clearGeminiKeys={clearGeminiKeys}
              />
            </div>
          )}
        </div>
      </div>
    </main>
  )
}
