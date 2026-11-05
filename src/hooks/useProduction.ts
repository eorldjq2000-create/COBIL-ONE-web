"use client"

import React, { useState, useEffect, useMemo } from 'react'
import { db } from '@/lib/firebase'
import { collection, getDocs, query, where } from 'firebase/firestore'
import { toast } from 'sonner'
import { useSearchParams } from 'next/navigation'
import { useLocalizedRouter } from '@/hooks/useLocalizedRouter'
import { useAuth } from '@/contexts/AuthContext'
import { useFeatureFlags } from '@/contexts/FeatureFlagContext'
import { hasPermission, isCompanyWideScope } from '@/utils/permissions'
import { DEMO_BOMS } from '@/lib/demoData'
import { useQuery } from '@tanstack/react-query'
import dayjs from 'dayjs'
import { useApiClient } from '@/lib/apiClient'
import { useBomManagement, BomFormType, BomMaterial } from './production/useBomManagement'
import { useProductionOrders, OrderFormType } from './production/useProductionOrders'
import { fetchProductionData } from './production/fetchProductionData'

export type { BomFormType, BomMaterial, OrderFormType }

export function useProduction() {
  const { appUser, currentViewBranchId } = useAuth()
  const apiFetch = useApiClient()
  const { isDemoMode } = useFeatureFlags()
  const searchParams = useSearchParams()
  const router = useLocalizedRouter()

  const hasCustomPermission = hasPermission(appUser, 'canViewProduction', appUser?.companyDefaultWriteRank)
  const canWriteProduction = hasPermission(appUser, 'canWriteProduction', appUser?.companyDefaultWriteRank)
  const isDirectorOrAbove = isCompanyWideScope(appUser?.rank, appUser?.role)
  const myBranch = appUser?.branch || '본사'

  const tab = (searchParams.get('tab') as 'bom' | 'orders') || 'bom'
  const switchTab = (t: string) => router.push(`/production?tab=${t}`, { scroll: false })

  const [warehouses, setWarehouses] = useState<{ id: string; list_name: string; name?: string; branch_id?: string }[]>([])
  const [loading, setLoading] = useState(true)

  // 생산지시 현황 필터
  const [targetMonth, setTargetMonth] = useState(dayjs().format('YYYY-MM'))
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('all')
  const [orderWarehouseFilter, setOrderWarehouseFilter] = useState<string>('all')
  const [expandedOrderSections, setExpandedOrderSections] = useState<Record<string, boolean>>({})

  // 이전 달 스냅샷 가져오기
  const prevMonthStr = useMemo(() => {
    return dayjs(`${targetMonth}-01`).subtract(1, 'month').format('YYYY-MM')
  }, [targetMonth])

  const { data: snapshotData } = useQuery({
    queryKey: ['production_snapshot', appUser?.company_code, prevMonthStr],
    queryFn: async () => {
      if (!appUser?.company_code) return null
      const docSnap = await getDocs(query(collection(db, 'Companies', appUser.company_code, 'production_snapshots'), where('__name__', '==', prevMonthStr)))
      if (!docSnap.empty) {
        return docSnap.docs[0].data() as Record<string, unknown>
      }
      return null
    },
    enabled: !!appUser?.company_code,
    staleTime: 5 * 60 * 1000
  })

  const loadAll = async () => {
    if (!appUser?.company_code) return
    setLoading(true)
    try {
      const data = await fetchProductionData({
        appUser,
        currentViewBranchId,
        targetMonth
      })
      if (data) {
        setWarehouses(data.warehouses)
        bomMgmt.setBoms(data.boms)
        orderMgmt.setOrders(data.orders)
      }
    } catch (err) {
      console.error("Production loadAll error:", err)
      toast.error("생산 데이터 로드 중 오류가 발생했습니다.")
    } finally {
      setLoading(false)
    }
  }

  const bomMgmt = useBomManagement(appUser, warehouses, loadAll, apiFetch)
  const orderMgmt = useProductionOrders(appUser, bomMgmt.boms, warehouses, apiFetch, isDemoMode, loadAll)

  useEffect(() => { 
    if (appUser?.company_code) { 
      loadAll()
    } 
  }, [appUser?.company_code, appUser?.rank, appUser?.role, appUser?.branch, currentViewBranchId, targetMonth])

  const handleBomMove = async (bomId: string, targetWarehouseIds: string[]) => {
    if (!targetWarehouseIds || targetWarehouseIds.length === 0) {
      toast.error('창고를 1개 이상 선택하거나 전체 공용을 선택해주세요.')
      return
    }
    try {
      const isAll = targetWarehouseIds.includes('ALL')
      const whNames = isAll ? '전체 공용' : warehouses.filter(w => targetWarehouseIds.includes(w.id)).map(w => w.name).join(', ')
      
      const res = await apiFetch('/api/production/bom', {
        method: 'PUT',
        body: JSON.stringify({
          bomId,
          warehouse_ids: targetWarehouseIds,
          warehouse_name: whNames
        })
      })
      if (!res.ok) {
        const errData = await res.json()
        throw new Error(errData.error || '이동 실패')
      }
      toast.success('BOM 창고 설정이 변경되었습니다.')
      bomMgmt.setShowMoveModal(null)
      loadAll()
    } catch (e: any) {
      console.error(e)
      toast.error(e.message || '이동 실패')
    }
  }

  const filteredBoms = useMemo(() => {
    let result = isDemoMode ? [...DEMO_BOMS, ...bomMgmt.boms] : bomMgmt.boms;
    if (bomMgmt.activeBomWarehouseTab !== 'all') {
      result = result.filter(b => b.warehouse_ids?.includes('ALL') || b.warehouse_ids?.includes(bomMgmt.activeBomWarehouseTab))
    }
    if (bomMgmt.bomSearchQuery.trim() !== '') {
      const q = bomMgmt.bomSearchQuery.toLowerCase()
      result = result.filter(b => 
        (b.product_name || '').toLowerCase().includes(q) || 
        (b.product_code || '').toLowerCase().includes(q)
      )
    }
    return result
  }, [bomMgmt.boms, bomMgmt.activeBomWarehouseTab, bomMgmt.bomSearchQuery, isDemoMode])

  return {
    appUser,
    tab,
    switchTab,
    boms: isDemoMode ? [...DEMO_BOMS, ...bomMgmt.boms] : bomMgmt.boms,
    orders: orderMgmt.orders,
    warehouses,
    loading: isDemoMode ? false : loading,

    showBomForm: bomMgmt.showBomForm,
    setShowBomForm: bomMgmt.setShowBomForm,
    showOrderForm: orderMgmt.showOrderForm,
    setShowOrderForm: orderMgmt.setShowOrderForm,
    openOrderFormModal: orderMgmt.openOrderFormModal,
    processingOrderId: orderMgmt.processingOrderId,
    showMoveModal: bomMgmt.showMoveModal,
    setShowMoveModal: bomMgmt.setShowMoveModal,
    moveModalSelectedIds: bomMgmt.moveModalSelectedIds,
    setMoveModalSelectedIds: bomMgmt.setMoveModalSelectedIds,
    showOrderMoveModal: orderMgmt.showOrderMoveModal,
    setShowOrderMoveModal: orderMgmt.setShowOrderMoveModal,
    expandedBom: bomMgmt.expandedBom,
    setExpandedBom: bomMgmt.setExpandedBom,
    activeBomWarehouseTab: bomMgmt.activeBomWarehouseTab,
    setActiveBomWarehouseTab: bomMgmt.setActiveBomWarehouseTab,
    bomSearchQuery: bomMgmt.bomSearchQuery,
    setBomSearchQuery: bomMgmt.setBomSearchQuery,
    targetMonth,
    setTargetMonth,
    orderStatusFilter,
    setOrderStatusFilter,
    orderWarehouseFilter,
    setOrderWarehouseFilter,
    expandedOrderSections,
    setExpandedOrderSections,
    bomForm: bomMgmt.bomForm,
    setBomForm: bomMgmt.setBomForm,
    orderForm: orderMgmt.orderForm,
    setOrderForm: orderMgmt.setOrderForm,
    hasCustomPermission,
    canWriteProduction,
    isDirectorOrAbove,
    handleBomAdd: bomMgmt.handleBomAdd,
    handleOrderCreate: orderMgmt.handleOrderCreate,
    handleBomMove,
    handleOrderMove: orderMgmt.handleOrderMove,
    handleStatusChange: orderMgmt.handleStatusChange,
    handleProductionExcelUpload: orderMgmt.handleProductionExcelUpload,
    loadAll,
    downloadOrdersExcel: orderMgmt.downloadOrdersExcel,
    filteredBoms,
    myBranch,
    snapshotData
  }
}
