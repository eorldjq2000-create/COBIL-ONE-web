'use client'

import { useState, useEffect } from 'react'
import { auth, db } from '@/lib/firebase'
import { doc, getDoc, setDoc } from 'firebase/firestore'
import { logAdminAction } from '@/lib/auditLogger'
import { toast } from 'sonner'
import { useAuth } from '@/contexts/AuthContext'
import { useRouter, useSearchParams } from 'next/navigation'

export function useSystemApi() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [currentTab, setCurrentTab] = useState(searchParams.get('tab') || 'menus')
  
  // URL의 search params가 외부 요인으로 변경되었을 때 로컬 탭 상태 동기화
  useEffect(() => {
    const tab = searchParams.get('tab')
    if (tab && tab !== currentTab) {
      setCurrentTab(tab)
    }
  }, [searchParams, currentTab])

  const handleTabChange = (tabId: string) => {
    setCurrentTab(tabId)
    // scroll: false를 주어 스크롤이 위로 튀는 현상 방지
    router.replace(`/system-api?tab=${tabId}`, { scroll: false })
  }

  const { appUser } = useAuth()

  // Global Menu States
  const [menuWarehouseEnabled, setMenuWarehouseEnabled] = useState(true)
  const [menuFinanceEnabled, setMenuFinanceEnabled] = useState(true)
  const [menuSalesEnabled, setMenuSalesEnabled] = useState(true)
  const [menuProductionEnabled, setMenuProductionEnabled] = useState(true)
  const [menuHrEnabled, setMenuHrEnabled] = useState(true)
  const [menuApprovalEnabled, setMenuApprovalEnabled] = useState(true)
  const [menuScmEnabled, setMenuScmEnabled] = useState(true)
  const [menuCollaborationEnabled, setMenuCollaborationEnabled] = useState(true)
  const [isSavingMenus, setIsSavingMenus] = useState(false)

  // Submenu Detail States (100% Synced with MY-DB 7 ERP Modules)
  const [subWarehouseDashboard, setSubWarehouseDashboard] = useState(true)
  const [subWarehouseListsMaster, setSubWarehouseListsMaster] = useState(true)
  const [subWarehouseShorts, setSubWarehouseShorts] = useState(true)
  const [subWarehouseTransactions, setSubWarehouseTransactions] = useState(true)
  const [subWarehouseTransfer, setSubWarehouseTransfer] = useState(true)
  const [subWarehouseClients, setSubWarehouseClients] = useState(true)

  const [subFinanceExpenses, setSubFinanceExpenses] = useState(true)
  const [subFinanceAging, setSubFinanceAging] = useState(true)
  const [subFinanceAnalytics, setSubFinanceAnalytics] = useState(true)
  const [subFinanceBank, setSubFinanceBank] = useState(true)
  const [subFinanceLedger, setSubFinanceLedger] = useState(true)
  const [subFinanceJournal, setSubFinanceJournal] = useState(true)
  const [subFinanceJournalEntries, setSubFinanceJournalEntries] = useState(true)
  const [subFinanceTax, setSubFinanceTax] = useState(true)
  const [subFinanceTreasury, setSubFinanceTreasury] = useState(true)

  const [subSalesReceipt, setSubSalesReceipt] = useState(true)
  const [subSalesRegister, setSubSalesRegister] = useState(true)
  const [subSalesOrders, setSubSalesOrders] = useState(true)
  const [subSalesApprovals, setSubSalesApprovals] = useState(true)
  const [subSalesApproved, setSubSalesApproved] = useState(true)
  const [subSalesCollections, setSubSalesCollections] = useState(true)

  const [subProductionStatus, setSubProductionStatus] = useState(true)
  const [subProductionMps, setSubProductionMps] = useState(true)
  const [subProductionRouting, setSubProductionRouting] = useState(true)
  const [subProductionBom, setSubProductionBom] = useState(true)
  const [subProductionOrders, setSubProductionOrders] = useState(true)
  const [subProductionEquipment, setSubProductionEquipment] = useState(true)
  const [subProductionQc, setSubProductionQc] = useState(true)
  const [subProductionShifts, setSubProductionShifts] = useState(true)
  const [subProductionMrp, setSubProductionMrp] = useState(true)
  const [subProductionShadow, setSubProductionShadow] = useState(true)

  const [subHrDashboard, setSubHrDashboard] = useState(true)
  const [subHrAttendance, setSubHrAttendance] = useState(true)
  const [subHrPayroll, setSubHrPayroll] = useState(true)
  const [subHrLeave, setSubHrLeave] = useState(true)
  const [subHrStaff, setSubHrStaff] = useState(true)
  const [subHrRecruiting, setSubHrRecruiting] = useState(true)
  const [subHrContracts, setSubHrContracts] = useState(true)
  const [subHrEvaluation, setSubHrEvaluation] = useState(true)
  const [subHrInsurances, setSubHrInsurances] = useState(true)
  const [subHrWormAudit, setSubHrWormAudit] = useState(true)

  const [subApprovalHome, setSubApprovalHome] = useState(true)
  const [subApprovalMine, setSubApprovalMine] = useState(true)
  const [subApprovalPending, setSubApprovalPending] = useState(true)
  const [subApprovalEnterprise, setSubApprovalEnterprise] = useState(true)

  const [subScmDashboard, setSubScmDashboard] = useState(true)
  const [subScmPurchase, setSubScmPurchase] = useState(true)
  const [subScmSalesOrders, setSubScmSalesOrders] = useState(true)
  const [subScmEstimates, setSubScmEstimates] = useState(true)
  const [subScmInbound, setSubScmInbound] = useState(true)
  const [subScmPipeline, setSubScmPipeline] = useState(true)
  const [subScmShipments, setSubScmShipments] = useState(true)
  const [subScmReturns, setSubScmReturns] = useState(true)
  const [subScmAudit, setSubScmAudit] = useState(true)
  const [subScmClaims, setSubScmClaims] = useState(true)
  const [subScmTrade, setSubScmTrade] = useState(true)

  const [subCollabDashboard, setSubCollabDashboard] = useState(true)
  const [subCollabMeetings, setSubCollabMeetings] = useState(true)
  const [subCollabNotice, setSubCollabNotice] = useState(true)

  // Global Shared API Keys & Toggles States
  const [apiWeatherEnabled, setApiWeatherEnabled] = useState(false)
  const [apiWeatherKey, setApiWeatherKey] = useState("")

  const [apiTrackingEnabled, setApiTrackingEnabled] = useState(false)
  const [apiTrackingKey, setApiTrackingKey] = useState("")

  const [apiTaxInvoiceEnabled, setApiTaxInvoiceEnabled] = useState(false)
  const [apiPopbillId, setApiPopbillId] = useState("")
  const [apiPopbillAuthKey, setApiPopbillAuthKey] = useState("")

  const [apiCardEnabled, setApiCardEnabled] = useState(false)
  const [apiCodefCardClientId, setApiCodefCardClientId] = useState("")
  const [apiCodefCardClientSecret, setApiCodefCardClientSecret] = useState("")

  const [apiBankEnabled, setApiBankEnabled] = useState(false)
  const [apiCodefBankClientId, setApiCodefBankClientId] = useState("")
  const [apiCodefBankClientSecret, setApiCodefBankClientSecret] = useState("")

  const [apiOcrEnabled, setApiOcrEnabled] = useState(false)
  const [apiOpenAiKey, setApiOpenAiKey] = useState("")
  const [apiUpstageKey, setApiUpstageKey] = useState("")
  const [apiGeminiKey, setApiGeminiKey] = useState("")
  const [apiActiveOcrProvider, setApiActiveOcrProvider] = useState("upstage")

  const [isSavingGlobalApis, setIsSavingGlobalApis] = useState(false)
  const [isFetchingMenus, setIsFetchingMenus] = useState(true)
  const [isFetchingGlobalApis, setIsFetchingGlobalApis] = useState(true)
  const [isFetchingDashboardApis, setIsFetchingDashboardApis] = useState(true)
  const [globalApisLoadFailed, setGlobalApisLoadFailed] = useState(false)
  const [dashboardApisLoadFailed, setDashboardApisLoadFailed] = useState(false)

  // Fetch global menu settings
  useEffect(() => {
    const fetchGlobalMenus = async () => {
      try {
        const docSnap = await getDoc(doc(db, "system_config", "menus"))
        if (docSnap.exists()) {
          const data = docSnap.data()
          setMenuWarehouseEnabled(data.warehouse !== false)
          setMenuFinanceEnabled(data.finance !== false)
          setMenuSalesEnabled(data.sales !== false)
          setMenuProductionEnabled(data.production !== false)
          setMenuHrEnabled(data.hr !== false)
          setMenuApprovalEnabled(data.approval !== false)
          setMenuScmEnabled(data.scm !== false)
          setMenuCollaborationEnabled(data.collaboration !== false)

          // Load submenus
          setSubWarehouseDashboard(data.warehouse_dashboard !== false)
          setSubWarehouseListsMaster(data.warehouse_lists_master !== false)
          setSubWarehouseShorts(data.warehouse_shorts !== false)
          setSubWarehouseTransactions(data.warehouse_transactions !== false)
          setSubWarehouseTransfer(data.warehouse_transfer !== false)
          setSubWarehouseClients(data.warehouse_clients !== false)

          setSubFinanceExpenses(data.finance_expenses !== false)
          setSubFinanceAging(data.finance_aging !== false)
          setSubFinanceAnalytics(data.finance_analytics !== false)
          setSubFinanceBank(data.finance_bank !== false)
          setSubFinanceLedger(data.finance_ledger !== false)
          setSubFinanceJournal(data.finance_journal !== false)
          setSubFinanceJournalEntries(data.finance_journal_entries !== false)
          setSubFinanceTax(data.finance_tax !== false)
          setSubFinanceTreasury(data.finance_treasury !== false)

          setSubSalesReceipt(data.sales_receipt !== false)
          setSubSalesRegister(data.sales_register !== false)
          setSubSalesOrders(data.sales_orders !== false)
          setSubSalesApprovals(data.sales_approvals !== false)
          setSubSalesApproved(data.sales_approved !== false)
          setSubSalesCollections(data.sales_collections !== false)

          setSubProductionStatus(data.production_status !== false)
          setSubProductionMps(data.production_mps !== false)
          setSubProductionRouting(data.production_routing !== false)
          setSubProductionBom(data.production_bom !== false)
          setSubProductionOrders(data.production_orders !== false)
          setSubProductionEquipment(data.production_equipment !== false)
          setSubProductionQc(data.production_qc !== false)
          setSubProductionShifts(data.production_shifts !== false)
          setSubProductionMrp(data.production_mrp !== false)
          setSubProductionShadow(data.production_shadow !== false)

          setSubHrDashboard(data.hr_dashboard !== false)
          setSubHrAttendance(data.hr_attendance !== false)
          setSubHrPayroll(data.hr_payroll !== false)
          setSubHrLeave(data.hr_leave !== false)
          setSubHrStaff(data.hr_staff !== false)
          setSubHrRecruiting(data.hr_recruiting !== false)
          setSubHrContracts(data.hr_contracts !== false)
          setSubHrEvaluation(data.hr_evaluation !== false)
          setSubHrInsurances(data.hr_insurances !== false)
          setSubHrWormAudit(data.hr_worm_audit !== false)

          setSubApprovalHome(data.approval_home !== false)
          setSubApprovalMine(data.approval_mine !== false)
          setSubApprovalPending(data.approval_pending !== false)
          setSubApprovalEnterprise(data.approval_enterprise !== false)

          setSubScmDashboard(data.scm_dashboard !== false)
          setSubScmPurchase(data.scm_purchase !== false)
          setSubScmSalesOrders(data.scm_sales_orders !== false)
          setSubScmEstimates(data.scm_estimates !== false)
          setSubScmInbound(data.scm_inbound !== false)
          setSubScmPipeline(data.scm_pipeline !== false)
          setSubScmShipments(data.scm_shipments !== false)
          setSubScmReturns(data.scm_returns !== false)
          setSubScmAudit(data.scm_audit !== false)
          setSubScmClaims(data.scm_claims !== false)
          setSubScmTrade(data.scm_trade !== false)

          setSubHrDashboard(data.hr_dashboard !== false)
          setSubHrAttendance(data.hr_attendance !== false)
          setSubHrPayroll(data.hr_payroll !== false)
          setSubHrLeave(data.hr_leave !== false)
          setSubHrStaff(data.hr_staff !== false)

          setSubApprovalHome(data.approval_home !== false)
          setSubApprovalMine(data.approval_mine !== false)
          setSubApprovalPending(data.approval_pending !== false)

          setSubScmDashboard(data.scm_dashboard !== false)
          setSubScmEstimates(data.scm_estimates !== false)
          setSubScmInbound(data.scm_inbound !== false)
          setSubScmShipments(data.scm_shipments !== false)
          setSubScmReturns(data.scm_returns !== false)
          setSubScmAudit(data.scm_inventory_audit !== false)
          setSubScmClaims(data.scm_quality_claims !== false)

          setSubCollabDashboard(data.collaboration_dashboard !== false)
          setSubCollabMeetings(data.collaboration_meetings !== false)
          setSubCollabNotice(data.collaboration_notice !== false)
        }
      } catch (err) {
        console.error("Failed to load global menus config:", err)
      } finally {
        setIsFetchingMenus(false)
      }
    }
    fetchGlobalMenus()
  }, [])

  // Fetch global shared API keys and enabled statuses via Server API
  useEffect(() => {
    const fetchGlobalApis = async () => {
      try {
        const token = await auth?.currentUser?.getIdToken()
        const headers: Record<string, string> = {}
        if (token) {
          headers['Authorization'] = `Bearer ${token}`
        }
        const res = await fetch('/api/admin/system-config?docId=global_apis', {
          headers,
        })
        if (!res.ok) {
          throw new Error(`HTTP error ${res.status}`)
        }
        const data = await res.json()

        // 토글/비시크릿은 원값 반영
        setApiWeatherEnabled(data.weather_enabled ?? false)
        setApiTrackingEnabled(data.tracking_enabled ?? false)
        setApiTaxInvoiceEnabled(data.tax_invoice_enabled ?? false)
        setApiCardEnabled(data.card_enabled ?? false)
        setApiBankEnabled(data.bank_enabled ?? false)
        setApiOcrEnabled(data.ocr_enabled ?? false)
        setApiActiveOcrProvider(data.active_ocr_provider || "upstage")

        // 시크릿 state는 항상 빈 문자열로 유지 (마스킹 객체 대입 금지)
        setApiWeatherKey("")
        setApiTrackingKey("")
        setApiPopbillId("")
        setApiPopbillAuthKey("")
        setApiCodefCardClientId("")
        setApiCodefCardClientSecret("")
        setApiCodefBankClientId("")
        setApiCodefBankClientSecret("")
        setApiOpenAiKey("")
        setApiUpstageKey("")
        setApiGeminiKey("")

        setGlobalApisLoadFailed(false)
      } catch (err: any) {
        setGlobalApisLoadFailed(true)
        toast.error("글로벌 공유 API 설정을 불러오지 못했습니다.")
      } finally {
        setIsFetchingGlobalApis(false)
      }
    }
    fetchGlobalApis()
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

        warehouse_dashboard: subWarehouseDashboard,
        warehouse_lists_master: subWarehouseListsMaster,
        warehouse_shorts: subWarehouseShorts,
        warehouse_transactions: subWarehouseTransactions,
        warehouse_transfer: subWarehouseTransfer,
        warehouse_clients: subWarehouseClients,

        finance_expenses: subFinanceExpenses,
        finance_aging: subFinanceAging,
        finance_analytics: subFinanceAnalytics,
        finance_bank: subFinanceBank,
        finance_ledger: subFinanceLedger,
        finance_journal: subFinanceJournal,
        finance_journal_entries: subFinanceJournalEntries,
        finance_tax: subFinanceTax,
        finance_treasury: subFinanceTreasury,

        sales_receipt: subSalesReceipt,
        sales_register: subSalesRegister,
        sales_orders: subSalesOrders,
        sales_approvals: subSalesApprovals,
        sales_approved: subSalesApproved,
        sales_collections: subSalesCollections,

        production_status: subProductionStatus,
        production_mps: subProductionMps,
        production_routing: subProductionRouting,
        production_bom: subProductionBom,
        production_orders: subProductionOrders,
        production_equipment: subProductionEquipment,
        production_qc: subProductionQc,
        production_shifts: subProductionShifts,
        production_mrp: subProductionMrp,
        production_shadow: subProductionShadow,

        hr_dashboard: subHrDashboard,
        hr_attendance: subHrAttendance,
        hr_payroll: subHrPayroll,
        hr_leave: subHrLeave,
        hr_staff: subHrStaff,
        hr_recruiting: subHrRecruiting,
        hr_contracts: subHrContracts,
        hr_evaluation: subHrEvaluation,
        hr_insurances: subHrInsurances,
        hr_worm_audit: subHrWormAudit,

        approval_home: subApprovalHome,
        approval_mine: subApprovalMine,
        approval_pending: subApprovalPending,
        approval_enterprise: subApprovalEnterprise,

        scm_dashboard: subScmDashboard,
        scm_purchase: subScmPurchase,
        scm_sales_orders: subScmSalesOrders,
        scm_estimates: subScmEstimates,
        scm_inbound: subScmInbound,
        scm_pipeline: subScmPipeline,
        scm_shipments: subScmShipments,
        scm_returns: subScmReturns,
        scm_inventory_audit: subScmAudit,
        scm_quality_claims: subScmClaims,
        scm_trade: subScmTrade,

        collaboration_dashboard: subCollabDashboard,
        collaboration_meetings: subCollabMeetings,
        collaboration_notice: subCollabNotice
      }, { merge: true })

      toast.success("글로벌 메뉴 및 세부내역 활성화 설정이 저장되었습니다. 고객사 사이드바에 즉각 실시간 반영됩니다.")

      if (appUser) {
        await logAdminAction(
          'UPDATE_GLOBAL_MENUS',
          'global_menus',
          "글로벌 메뉴 및 세부내역 활성화 변경 완료"
        )
      }
    } catch (err) {
      console.error("Failed to save global menus config:", err)
      toast.error("설정 저장에 실패했습니다.")
    } finally {
      setIsSavingMenus(false)
    }
  }

  const handleSaveGlobalApis = async () => {
    if (globalApisLoadFailed) {
      toast.error("설정을 정상적으로 불러오지 못한 상태에서는 저장할 수 없습니다. 새로고침 후 다시 시도해주세요.")
      return
    }

    setIsSavingGlobalApis(true)
    try {
      const token = await auth?.currentUser?.getIdToken()
      if (!token) {
        throw new Error("인증 세션이 만료되었습니다. 다시 로그인해주세요.")
      }

      // 비시크릿 토글 및 설정은 원값 그대로 전송
      const payload: Record<string, any> = {
        weather_enabled: apiWeatherEnabled,
        tracking_enabled: apiTrackingEnabled,
        tax_invoice_enabled: apiTaxInvoiceEnabled,
        card_enabled: apiCardEnabled,
        bank_enabled: apiBankEnabled,
        ocr_enabled: apiOcrEnabled,
        active_ocr_provider: apiActiveOcrProvider,
      }

      // 시크릿 필드는 trim() 결과가 빈 문자열이 아닌 경우에만 본문에 포함 (미수정 시 기존 값 보존)
      if (apiWeatherKey.trim()) payload.weather_key = apiWeatherKey.trim()
      if (apiTrackingKey.trim()) payload.tracking_api_key = apiTrackingKey.trim()
      if (apiPopbillId.trim()) payload.popbill_id = apiPopbillId.trim()
      if (apiPopbillAuthKey.trim()) payload.popbill_auth_key = apiPopbillAuthKey.trim()
      if (apiCodefCardClientId.trim()) payload.codef_card_client_id = apiCodefCardClientId.trim()
      if (apiCodefCardClientSecret.trim()) payload.codef_card_client_secret = apiCodefCardClientSecret.trim()
      if (apiCodefBankClientId.trim()) payload.codef_bank_client_id = apiCodefBankClientId.trim()
      if (apiCodefBankClientSecret.trim()) payload.codef_bank_client_secret = apiCodefBankClientSecret.trim()
      if (apiOpenAiKey.trim()) payload.openai_key = apiOpenAiKey.trim()
      if (apiUpstageKey.trim()) payload.upstage_key = apiUpstageKey.trim()
      if (apiGeminiKey.trim()) payload.gemini_key = apiGeminiKey.trim()

      const res = await fetch('/api/admin/system-config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          docId: 'global_apis',
          ...payload,
        }),
      })

      const resData = await res.json()
      if (!res.ok) {
        throw new Error(resData.error || "API 설정 저장에 실패했습니다.")
      }

      toast.success("글로벌 공유 API 설정이 성공적으로 저장되었습니다.")

      // 저장 성공 후 입력 필드 초기화
      setApiWeatherKey("")
      setApiTrackingKey("")
      setApiPopbillId("")
      setApiPopbillAuthKey("")
      setApiCodefCardClientId("")
      setApiCodefCardClientSecret("")
      setApiCodefBankClientId("")
      setApiCodefBankClientSecret("")
      setApiOpenAiKey("")
      setApiUpstageKey("")
      setApiGeminiKey("")

      if (appUser) {
        await logAdminAction(
          'UPDATE_GLOBAL_APIS',
          'global_apis',
          "글로벌 공유 API 연동 설정 변경 완료"
        )
      }
    } catch (err: any) {
      toast.error(err?.message || "API 설정 저장에 실패했습니다.")
    } finally {
      setIsSavingGlobalApis(false)
    }
  }


  // Dashboard APIs (Migrated from Settings)
  const [geminiKeys, setGeminiKeys] = useState<string[]>([])
  const [weatherKey, setWeatherKey] = useState('')
  const [storedGeminiKeyCount, setStoredGeminiKeyCount] = useState<number>(0)
  const [storedWeatherKeySaved, setStoredWeatherKeySaved] = useState<boolean>(false)
  const [isSavingDashboardApis, setIsSavingDashboardApis] = useState(false)

  useEffect(() => {
    const fetchDashboardApis = async () => {
      try {
        const token = await auth?.currentUser?.getIdToken()
        const headers: Record<string, string> = {}
        if (token) {
          headers['Authorization'] = `Bearer ${token}`
        }
        const res = await fetch('/api/admin/system-config?docId=dashboard_apis', {
          headers,
        })
        if (!res.ok) {
          throw new Error(`HTTP error ${res.status}`)
        }
        const data = await res.json()
        setStoredGeminiKeyCount(data.gemini_keys?.count ?? 0)
        setStoredWeatherKeySaved(data.weather_key?.hasValue === true)
        // 시크릿 state는 마스킹 객체 대입을 방지하고 항상 빈 값으로 유지
        setGeminiKeys([])
        setWeatherKey('')
        setDashboardApisLoadFailed(false)
      } catch (e: any) {
        setDashboardApisLoadFailed(true)
        toast.error("대시보드 API 설정을 불러오지 못했습니다.")
      } finally {
        setIsFetchingDashboardApis(false)
      }
    }
    fetchDashboardApis()
  }, [])

  const clearGeminiKeys = async () => {
    if (dashboardApisLoadFailed) {
      toast.error("설정을 정상적으로 불러오지 못한 상태에서는 삭제할 수 없습니다. 새로고침 후 다시 시도해주세요.")
      return
    }

    try {
      const token = await auth?.currentUser?.getIdToken()
      if (!token) {
        throw new Error("인증 세션이 만료되었습니다. 다시 로그인해주세요.")
      }

      const res = await fetch('/api/admin/system-config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          docId: 'dashboard_apis',
          clearFields: ['gemini_keys'],
        }),
      })

      const resData = await res.json()
      if (!res.ok) {
        throw new Error(resData.error || '제미나이 키 삭제 실패')
      }

      setStoredGeminiKeyCount(0)
      toast.success("저장된 제미나이 키가 모두 삭제되었습니다.")
    } catch (e: any) {
      toast.error(e?.message || '제미나이 키 삭제 실패')
    }
  }

  const handleSaveDashboardApis = async () => {
    if (dashboardApisLoadFailed) {
      toast.error("설정을 정상적으로 불러오지 못한 상태에서는 저장할 수 없습니다. 새로고침 후 다시 시도해주세요.")
      return
    }

    setIsSavingDashboardApis(true)
    try {
      const token = await auth?.currentUser?.getIdToken()
      if (!token) {
        throw new Error("인증 세션이 만료되었습니다. 다시 로그인해주세요.")
      }

      const payload: Record<string, any> = {}
      const validGeminiKeys = geminiKeys.filter((k) => typeof k === 'string' && k.trim() !== '')
      if (validGeminiKeys.length > 0) {
        payload.gemini_keys = validGeminiKeys
      }
      if (weatherKey.trim()) {
        payload.weather_key = weatherKey.trim()
      }

      const res = await fetch('/api/admin/system-config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          docId: 'dashboard_apis',
          ...payload,
        }),
      })

      const resData = await res.json()
      if (!res.ok) {
        throw new Error(resData.error || 'API 저장 실패')
      }

      toast.success("대시보드 API 키 설정이 저장되었습니다.")
      setGeminiKeys([])
      setWeatherKey('')
    } catch (e: any) {
      toast.error(e?.message || 'API 저장 실패')
    } finally {
      setIsSavingDashboardApis(false)
    }
  }


  return {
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
  }
}
