'use client'

import React from 'react'
import ModuleCard from './ModuleCard'
import type { useSystemMenus } from '@/hooks/system/useSystemMenus'

interface SystemMenusSectionProps {
  menuState: ReturnType<typeof useSystemMenus>
}

export default function SystemMenusSection({ menuState }: SystemMenusSectionProps) {
  const m = menuState

  if (m.isFetchingMenus) {
    return (
      <div className="animate-pulse space-y-4">
        <div className="h-64 bg-white/40 dark:bg-neutral-900/40 rounded-3xl"></div>
      </div>
    )
  }

  return (
    <section className="bg-white/40 dark:bg-neutral-900/40 backdrop-blur-2xl p-6 rounded-3xl border border-white/60 dark:border-neutral-700/40 shadow-xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-neutral-900 dark:text-white">글로벌 시스템 메뉴 제어</h2>
          <p className="text-xs text-neutral-500 mt-1">비활성화 시 모든 고객사 사이드바에서 해당 모듈이 즉시 숨김 처리됩니다.</p>
        </div>
        <button
          type="button"
          onClick={m.handleSaveGlobalMenus}
          disabled={m.isSavingMenus}
          className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs transition disabled:opacity-50"
        >
          {m.isSavingMenus ? '메뉴 설정 저장 중...' : '메뉴 설정 저장'}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <ModuleCard
          title="창고 & 재고 관리" id="warehouse"
          enabled={m.menuWarehouseEnabled} setEnabled={m.setMenuWarehouseEnabled}
          submenus={[
            { label: '창고 대시보드', state: m.subWarehouseDashboard, setState: m.setSubWarehouseDashboard },
            { label: '재고 마스터', state: m.subWarehouseListsMaster, setState: m.setSubWarehouseListsMaster },
            { label: '결품 분석', state: m.subWarehouseShorts, setState: m.setSubWarehouseShorts },
            { label: '입출고 수불', state: m.subWarehouseTransactions, setState: m.setSubWarehouseTransactions },
            { label: '창고 이동', state: m.subWarehouseTransfer, setState: m.setSubWarehouseTransfer },
            { label: '위탁 보관사', state: m.subWarehouseClients, setState: m.setSubWarehouseClients },
          ]}
        />
        <ModuleCard
          title="회계 & 재무 관리" id="finance"
          enabled={m.menuFinanceEnabled} setEnabled={m.setMenuFinanceEnabled}
          submenus={[
            { label: '지출결의서', state: m.subFinanceExpenses, setState: m.setSubFinanceExpenses },
            { label: '매출채권 연령', state: m.subFinanceAging, setState: m.setSubFinanceAging },
            { label: '재무 분석', state: m.subFinanceAnalytics, setState: m.setSubFinanceAnalytics },
            { label: '통장 관리', state: m.subFinanceBank, setState: m.setSubFinanceBank },
            { label: '총계정원장', state: m.subFinanceLedger, setState: m.setSubFinanceLedger },
            { label: '분개장', state: m.subFinanceJournal, setState: m.setSubFinanceJournal },
            { label: '전표 입력', state: m.subFinanceJournalEntries, setState: m.setSubFinanceJournalEntries },
            { label: '세무 신고', state: m.subFinanceTax, setState: m.setSubFinanceTax },
            { label: '자금 시재', state: m.subFinanceTreasury, setState: m.setSubFinanceTreasury },
          ]}
        />
        <ModuleCard
          title="영업 & 고객 관리" id="sales"
          enabled={m.menuSalesEnabled} setEnabled={m.setMenuSalesEnabled}
          submenus={[
            { label: '수금 관리', state: m.subSalesReceipt, setState: m.setSubSalesReceipt },
            { label: '고객 대장', state: m.subSalesRegister, setState: m.setSubSalesRegister },
            { label: '주문서 접수', state: m.subSalesOrders, setState: m.setSubSalesOrders },
            { label: '결재 대기', state: m.subSalesApprovals, setState: m.setSubSalesApprovals },
            { label: '승인 주문', state: m.subSalesApproved, setState: m.setSubSalesApproved },
            { label: '미수금 회수', state: m.subSalesCollections, setState: m.setSubSalesCollections },
          ]}
        />
        <ModuleCard
          title="생산 & 공정 관리" id="production"
          enabled={m.menuProductionEnabled} setEnabled={m.setMenuProductionEnabled}
          submenus={[
            { label: '생산 현황', state: m.subProductionStatus, setState: m.setSubProductionStatus },
            { label: 'MPS 계획', state: m.subProductionMps, setState: m.setSubProductionMps },
            { label: '공정 라우팅', state: m.subProductionRouting, setState: m.setSubProductionRouting },
            { label: 'BOM 마스터', state: m.subProductionBom, setState: m.setSubProductionBom },
            { label: '작업 지시서', state: m.subProductionOrders, setState: m.setSubProductionOrders },
            { label: '설비 점검', state: m.subProductionEquipment, setState: m.setSubProductionEquipment },
            { label: 'QC 품질', state: m.subProductionQc, setState: m.setSubProductionQc },
            { label: '교대 편성', state: m.subProductionShifts, setState: m.setSubProductionShifts },
            { label: 'MRP 자재소요', state: m.subProductionMrp, setState: m.setSubProductionMrp },
            { label: '그림자 재고', state: m.subProductionShadow, setState: m.setSubProductionShadow },
          ]}
        />
        <ModuleCard
          title="인사 & 급여 관리" id="hr"
          enabled={m.menuHrEnabled} setEnabled={m.setMenuHrEnabled}
          submenus={[
            { label: '인사 대시보드', state: m.subHrDashboard, setState: m.setSubHrDashboard },
            { label: '근태 관리', state: m.subHrAttendance, setState: m.setSubHrAttendance },
            { label: '급여 명세', state: m.subHrPayroll, setState: m.setSubHrPayroll },
            { label: '휴가 관리', state: m.subHrLeave, setState: m.setSubHrLeave },
            { label: '임직원 명부', state: m.subHrStaff, setState: m.setSubHrStaff },
            { label: '채용 관리', state: m.subHrRecruiting, setState: m.setSubHrRecruiting },
            { label: '근로계약서', state: m.subHrContracts, setState: m.setSubHrContracts },
            { label: '인사 평가', state: m.subHrEvaluation, setState: m.setSubHrEvaluation },
            { label: '4대보험', state: m.subHrInsurances, setState: m.setSubHrInsurances },
            { label: 'WORM 감사', state: m.subHrWormAudit, setState: m.setSubHrWormAudit },
          ]}
        />
        <ModuleCard
          title="전자결재" id="approval"
          enabled={m.menuApprovalEnabled} setEnabled={m.setMenuApprovalEnabled}
          submenus={[
            { label: '결재 홈', state: m.subApprovalHome, setState: m.setSubApprovalHome },
            { label: '내 기안함', state: m.subApprovalMine, setState: m.setSubApprovalMine },
            { label: '대기 문서', state: m.subApprovalPending, setState: m.setSubApprovalPending },
            { label: '기업 공용', state: m.subApprovalEnterprise, setState: m.setSubApprovalEnterprise },
          ]}
        />
        <ModuleCard
          title="SCM 공급망 관리" id="scm"
          enabled={m.menuScmEnabled} setEnabled={m.setMenuScmEnabled}
          submenus={[
            { label: 'SCM 대시보드', state: m.subScmDashboard, setState: m.setSubScmDashboard },
            { label: '구매 발주', state: m.subScmPurchase, setState: m.setSubScmPurchase },
            { label: '수주 현황', state: m.subScmSalesOrders, setState: m.setSubScmSalesOrders },
            { label: '견적 관리', state: m.subScmEstimates, setState: m.setSubScmEstimates },
            { label: '입고 관리', state: m.subScmInbound, setState: m.setSubScmInbound },
            { label: '공급 파이프라인', state: m.subScmPipeline, setState: m.setSubScmPipeline },
            { label: '출하 관리', state: m.subScmShipments, setState: m.setSubScmShipments },
            { label: '반품 관리', state: m.subScmReturns, setState: m.setSubScmReturns },
            { label: '재고 실사', state: m.subScmAudit, setState: m.setSubScmAudit },
            { label: '품질 클레임', state: m.subScmClaims, setState: m.setSubScmClaims },
            { label: '무역 서류', state: m.subScmTrade, setState: m.setSubScmTrade },
          ]}
        />
        <ModuleCard
          title="협업 & 공지" id="collaboration"
          enabled={m.menuCollaborationEnabled} setEnabled={m.setMenuCollaborationEnabled}
          submenus={[
            { label: '협업 홈', state: m.subCollabDashboard, setState: m.setSubCollabDashboard },
            { label: '회의실 예약', state: m.subCollabMeetings, setState: m.setSubCollabMeetings },
            { label: '전사 공지', state: m.subCollabNotice, setState: m.setSubCollabNotice },
          ]}
        />
      </div>
    </section>
  )
}
