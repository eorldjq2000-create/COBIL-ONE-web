'use client'

import { useState, useEffect } from 'react'
import { db } from '@/lib/firebase'
import { doc, getDoc, setDoc } from 'firebase/firestore'
import { logAdminAction } from '@/lib/auditLogger'
import { toast } from 'sonner'
import { useAuth } from '@/contexts/AuthContext'

export function useSystemMenus() {
  const { appUser } = useAuth()
  const [menuWarehouseEnabled, setMenuWarehouseEnabled] = useState(true)
  const [menuFinanceEnabled, setMenuFinanceEnabled] = useState(true)
  const [menuSalesEnabled, setMenuSalesEnabled] = useState(true)
  const [menuProductionEnabled, setMenuProductionEnabled] = useState(true)
  const [menuHrEnabled, setMenuHrEnabled] = useState(true)
  const [menuApprovalEnabled, setMenuApprovalEnabled] = useState(true)
  const [menuScmEnabled, setMenuScmEnabled] = useState(true)
  const [menuCollaborationEnabled, setMenuCollaborationEnabled] = useState(true)
  const [isSavingMenus, setIsSavingMenus] = useState(false)
  const [isFetchingMenus, setIsFetchingMenus] = useState(true)

  // Submenus state map
  const [subs, setSubs] = useState<Record<string, boolean>>({
    warehouse_dashboard: true, warehouse_lists_master: true, warehouse_shorts: true,
    warehouse_transactions: true, warehouse_transfer: true, warehouse_clients: true,
    finance_expenses: true, finance_aging: true, finance_analytics: true,
    finance_bank: true, finance_ledger: true, finance_journal: true,
    finance_journal_entries: true, finance_tax: true, finance_treasury: true,
    sales_receipt: true, sales_register: true, sales_orders: true,
    sales_approvals: true, sales_approved: true, sales_collections: true,
    production_status: true, production_mps: true, production_routing: true,
    production_bom: true, production_orders: true, production_equipment: true,
    production_qc: true, production_shifts: true, production_mrp: true, production_shadow: true,
    hr_dashboard: true, hr_attendance: true, hr_payroll: true, hr_leave: true, hr_staff: true,
    hr_recruiting: true, hr_contracts: true, hr_evaluation: true, hr_insurances: true, hr_worm_audit: true,
    approval_home: true, approval_mine: true, approval_pending: true, approval_enterprise: true,
    scm_dashboard: true, scm_purchase: true, scm_sales_orders: true, scm_estimates: true,
    scm_inbound: true, scm_pipeline: true, scm_shipments: true, scm_returns: true,
    scm_audit: true, scm_claims: true, scm_trade: true,
    collab_dashboard: true, collab_meetings: true, collab_notice: true,
  })

  const setSub = (k: string, v: boolean) => setSubs(prev => ({ ...prev, [k]: v }))

  useEffect(() => {
    const fetchGlobalMenus = async () => {
      try {
        const snap = await getDoc(doc(db, "system_config", "menus"))
        if (snap.exists()) {
          const d = snap.data()
          setMenuWarehouseEnabled(d.warehouse !== false)
          setMenuFinanceEnabled(d.finance !== false)
          setMenuSalesEnabled(d.sales !== false)
          setMenuProductionEnabled(d.production !== false)
          setMenuHrEnabled(d.hr !== false)
          setMenuApprovalEnabled(d.approval !== false)
          setMenuScmEnabled(d.scm !== false)
          setMenuCollaborationEnabled(d.collaboration !== false)
        }
      } catch (err) {
        console.error("Failed to load global menus config:", err)
      } finally {
        setIsFetchingMenus(false)
      }
    }
    fetchGlobalMenus()
  }, [])

  const handleSaveGlobalMenus = async () => {
    setIsSavingMenus(true)
    try {
      await setDoc(doc(db, "system_config", "menus"), {
        warehouse: menuWarehouseEnabled,
        finance: menuFinanceEnabled,
        sales: menuSalesEnabled,
        production: menuProductionEnabled,
        hr: menuHrEnabled,
        approval: menuApprovalEnabled,
        scm: menuScmEnabled,
        collaboration: menuCollaborationEnabled,
        ...subs,
      }, { merge: true })

      toast.success("글로벌 메뉴 및 세부내역 활성화 설정이 저장되었습니다.")
      if (appUser) {
        await logAdminAction('UPDATE_GLOBAL_MENUS', 'global_menus', "글로벌 메뉴 변경 완료")
      }
    } catch {
      toast.error("설정 저장에 실패했습니다.")
    } finally {
      setIsSavingMenus(false)
    }
  }

  return {
    menuWarehouseEnabled, setMenuWarehouseEnabled,
    menuFinanceEnabled, setMenuFinanceEnabled,
    menuSalesEnabled, setMenuSalesEnabled,
    menuProductionEnabled, setMenuProductionEnabled,
    menuHrEnabled, setMenuHrEnabled,
    menuApprovalEnabled, setMenuApprovalEnabled,
    menuScmEnabled, setMenuScmEnabled,
    menuCollaborationEnabled, setMenuCollaborationEnabled,
    isSavingMenus, setIsSavingMenus, isFetchingMenus,
    subs, setSub, handleSaveGlobalMenus,
    // backward-compatible getters and setters
    subWarehouseDashboard: subs.warehouse_dashboard, setSubWarehouseDashboard: (v: boolean) => setSub('warehouse_dashboard', v),
    subWarehouseListsMaster: subs.warehouse_lists_master, setSubWarehouseListsMaster: (v: boolean) => setSub('warehouse_lists_master', v),
    subWarehouseShorts: subs.warehouse_shorts, setSubWarehouseShorts: (v: boolean) => setSub('warehouse_shorts', v),
    subWarehouseTransactions: subs.warehouse_transactions, setSubWarehouseTransactions: (v: boolean) => setSub('warehouse_transactions', v),
    subWarehouseTransfer: subs.warehouse_transfer, setSubWarehouseTransfer: (v: boolean) => setSub('warehouse_transfer', v),
    subWarehouseClients: subs.warehouse_clients, setSubWarehouseClients: (v: boolean) => setSub('warehouse_clients', v),
    subFinanceExpenses: subs.finance_expenses, setSubFinanceExpenses: (v: boolean) => setSub('finance_expenses', v),
    subFinanceAging: subs.finance_aging, setSubFinanceAging: (v: boolean) => setSub('finance_aging', v),
    subFinanceAnalytics: subs.finance_analytics, setSubFinanceAnalytics: (v: boolean) => setSub('finance_analytics', v),
    subFinanceBank: subs.finance_bank, setSubFinanceBank: (v: boolean) => setSub('finance_bank', v),
    subFinanceLedger: subs.finance_ledger, setSubFinanceLedger: (v: boolean) => setSub('finance_ledger', v),
    subFinanceJournal: subs.finance_journal, setSubFinanceJournal: (v: boolean) => setSub('finance_journal', v),
    subFinanceJournalEntries: subs.finance_journal_entries, setSubFinanceJournalEntries: (v: boolean) => setSub('finance_journal_entries', v),
    subFinanceTax: subs.finance_tax, setSubFinanceTax: (v: boolean) => setSub('finance_tax', v),
    subFinanceTreasury: subs.finance_treasury, setSubFinanceTreasury: (v: boolean) => setSub('finance_treasury', v),
    subSalesReceipt: subs.sales_receipt, setSubSalesReceipt: (v: boolean) => setSub('sales_receipt', v),
    subSalesRegister: subs.sales_register, setSubSalesRegister: (v: boolean) => setSub('sales_register', v),
    subSalesOrders: subs.sales_orders, setSubSalesOrders: (v: boolean) => setSub('sales_orders', v),
    subSalesApprovals: subs.sales_approvals, setSubSalesApprovals: (v: boolean) => setSub('sales_approvals', v),
    subSalesApproved: subs.sales_approved, setSubSalesApproved: (v: boolean) => setSub('sales_approved', v),
    subSalesCollections: subs.sales_collections, setSubSalesCollections: (v: boolean) => setSub('sales_collections', v),
    subProductionStatus: subs.production_status, setSubProductionStatus: (v: boolean) => setSub('production_status', v),
    subProductionMps: subs.production_mps, setSubProductionMps: (v: boolean) => setSub('production_mps', v),
    subProductionRouting: subs.production_routing, setSubProductionRouting: (v: boolean) => setSub('production_routing', v),
    subProductionBom: subs.production_bom, setSubProductionBom: (v: boolean) => setSub('production_bom', v),
    subProductionOrders: subs.production_orders, setSubProductionOrders: (v: boolean) => setSub('production_orders', v),
    subProductionEquipment: subs.production_equipment, setSubProductionEquipment: (v: boolean) => setSub('production_equipment', v),
    subProductionQc: subs.production_qc, setSubProductionQc: (v: boolean) => setSub('production_qc', v),
    subProductionShifts: subs.production_shifts, setSubProductionShifts: (v: boolean) => setSub('production_shifts', v),
    subProductionMrp: subs.production_mrp, setSubProductionMrp: (v: boolean) => setSub('production_mrp', v),
    subProductionShadow: subs.production_shadow, setSubProductionShadow: (v: boolean) => setSub('production_shadow', v),
    subHrDashboard: subs.hr_dashboard, setSubHrDashboard: (v: boolean) => setSub('hr_dashboard', v),
    subHrAttendance: subs.hr_attendance, setSubHrAttendance: (v: boolean) => setSub('hr_attendance', v),
    subHrPayroll: subs.hr_payroll, setSubHrPayroll: (v: boolean) => setSub('hr_payroll', v),
    subHrLeave: subs.hr_leave, setSubHrLeave: (v: boolean) => setSub('hr_leave', v),
    subHrStaff: subs.hr_staff, setSubHrStaff: (v: boolean) => setSub('hr_staff', v),
    subHrRecruiting: subs.hr_recruiting, setSubHrRecruiting: (v: boolean) => setSub('hr_recruiting', v),
    subHrContracts: subs.hr_contracts, setSubHrContracts: (v: boolean) => setSub('hr_contracts', v),
    subHrEvaluation: subs.hr_evaluation, setSubHrEvaluation: (v: boolean) => setSub('hr_evaluation', v),
    subHrInsurances: subs.hr_insurances, setSubHrInsurances: (v: boolean) => setSub('hr_insurances', v),
    subHrWormAudit: subs.hr_worm_audit, setSubHrWormAudit: (v: boolean) => setSub('hr_worm_audit', v),
    subApprovalHome: subs.approval_home, setSubApprovalHome: (v: boolean) => setSub('approval_home', v),
    subApprovalMine: subs.approval_mine, setSubApprovalMine: (v: boolean) => setSub('approval_mine', v),
    subApprovalPending: subs.approval_pending, setSubApprovalPending: (v: boolean) => setSub('approval_pending', v),
    subApprovalEnterprise: subs.approval_enterprise, setSubApprovalEnterprise: (v: boolean) => setSub('approval_enterprise', v),
    subScmDashboard: subs.scm_dashboard, setSubScmDashboard: (v: boolean) => setSub('scm_dashboard', v),
    subScmPurchase: subs.scm_purchase, setSubScmPurchase: (v: boolean) => setSub('scm_purchase', v),
    subScmSalesOrders: subs.scm_sales_orders, setSubScmSalesOrders: (v: boolean) => setSub('scm_sales_orders', v),
    subScmEstimates: subs.scm_estimates, setSubScmEstimates: (v: boolean) => setSub('scm_estimates', v),
    subScmInbound: subs.scm_inbound, setSubScmInbound: (v: boolean) => setSub('scm_inbound', v),
    subScmPipeline: subs.scm_pipeline, setSubScmPipeline: (v: boolean) => setSub('scm_pipeline', v),
    subScmShipments: subs.scm_shipments, setSubScmShipments: (v: boolean) => setSub('scm_shipments', v),
    subScmReturns: subs.scm_returns, setSubScmReturns: (v: boolean) => setSub('scm_returns', v),
    subScmAudit: subs.scm_audit, setSubScmAudit: (v: boolean) => setSub('scm_audit', v),
    subScmClaims: subs.scm_claims, setSubScmClaims: (v: boolean) => setSub('scm_claims', v),
    subScmTrade: subs.scm_trade, setSubScmTrade: (v: boolean) => setSub('scm_trade', v),
    subCollabDashboard: subs.collab_dashboard, setSubCollabDashboard: (v: boolean) => setSub('collab_dashboard', v),
    subCollabMeetings: subs.collab_meetings, setSubCollabMeetings: (v: boolean) => setSub('collab_meetings', v),
    subCollabNotice: subs.collab_notice, setSubCollabNotice: (v: boolean) => setSub('collab_notice', v),
  }
}
