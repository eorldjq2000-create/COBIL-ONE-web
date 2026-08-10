"use client"

import React, { useState, useEffect, useMemo } from 'react'
import { db } from '@/lib/firebase'
import { 
  collection, getDocs, addDoc, updateDoc, doc, 
  serverTimestamp, writeBatch, query, where 
} from 'firebase/firestore'
import { toast } from 'sonner'
import { useSearchParams, useRouter } from 'next/navigation'
import * as XLSX from 'xlsx'
import { useAuth } from '@/contexts/AuthContext'
import { useFeatureFlags } from '@/contexts/FeatureFlagContext'
import { hasPermission } from '@/utils/permissions'
import { DEMO_BOMS, DEMO_PRODUCTION_ORDERS } from '@/lib/demoData'
import { parseExcelFile } from '@/lib/excelUtils'
import { useQuery } from '@tanstack/react-query'
import dayjs from 'dayjs'


export interface BomMaterial {
  name: string
  qty: string | number
  unit: string
}

export interface BomFormType {
  product_name: string
  product_code: string
  unit: string
  warehouse_ids: string[]
  materials: BomMaterial[]
}

export interface OrderFormType {
  bom_id: string
  bom_name: string
  qty: string
  planned_date: string
  warehouse_id: string
  memo: string
}

export function useProduction() {
  const { appUser, currentViewBranchId } = useAuth()
  const { isDemoMode } = useFeatureFlags()
  const searchParams = useSearchParams()
  const router = useRouter()

  const hasCustomPermission = hasPermission(appUser, 'canViewProduction', appUser?.companyDefaultWriteRank)
  const canWriteProduction = hasPermission(appUser, 'canWriteProduction', appUser?.companyDefaultWriteRank)
  const isDirectorOrAbove = appUser?.role === 'master' || appUser?.rank === '대표' || appUser?.rank === '이사'
  const myBranch = (appUser as any)?.branch || '본사'

  const tab = (searchParams.get('tab') as 'bom' | 'orders') || 'bom'
  const switchTab = (t: string) => router.push(`/production?tab=${t}`, { scroll: false })

  const [boms, setBoms] = useState<any[]>([])
  const [orders, setOrders] = useState<any[]>([])
  const [warehouses, setWarehouses] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  const [showBomForm, setShowBomForm] = useState(false)
  const [showOrderForm, setShowOrderForm] = useState(false)
  const [showMoveModal, setShowMoveModal] = useState<{ id: string, warehouse_ids: string[] } | null>(null)
  const [moveModalSelectedIds, setMoveModalSelectedIds] = useState<string[]>([])
  const [showOrderMoveModal, setShowOrderMoveModal] = useState<{ id: string, current_warehouse: string } | null>(null)

  const [expandedBom, setExpandedBom] = useState<string | null>(null)
  const [activeBomWarehouseTab, setActiveBomWarehouseTab] = useState<string>('all')
  const [bomSearchQuery, setBomSearchQuery] = useState('')
  
  // 생산지시 현황 필터
  const [targetMonth, setTargetMonth] = useState(dayjs().format('YYYY-MM'))
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('all')
  const [orderWarehouseFilter, setOrderWarehouseFilter] = useState<string>('all')
  const [expandedOrderSections, setExpandedOrderSections] = useState<Record<string, boolean>>({})

  // BOM 폼
  const [bomForm, setBomForm] = useState<BomFormType>({ 
    product_name: '', 
    product_code: '', 
    unit: '개', 
    warehouse_ids: [], 
    materials: [{ name: '', qty: '', unit: 'kg' }] 
  })
  
  // 생산지시 폼
  const [orderForm, setOrderForm] = useState<OrderFormType>({ 
    bom_id: '', 
    bom_name: '', 
    qty: '', 
    planned_date: '', 
    warehouse_id: '', 
    memo: '' 
  })

  useEffect(() => { 
    if (appUser?.company_code) { 
      loadAll()
    } 
  }, [appUser?.company_code, appUser?.rank, appUser?.role, appUser?.branch, currentViewBranchId, targetMonth])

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
        return docSnap.docs[0].data() as any
      }
      return null
    },
    enabled: !!appUser?.company_code,
    staleTime: 5 * 60 * 1000 // 5분 캐시
  })

  const loadAll = async () => {
    if (!appUser?.company_code) return
    setLoading(true)
    const cc = appUser.company_code
    try {
      // 당월 쿼리 (created_at 기준)
      const startDate = dayjs(`${targetMonth}-01`).toDate();
      const endDate = dayjs(`${targetMonth}-01`).add(1, 'month').toDate();
      
      const [whSnap, bomSnap, orderRangeSnap, orderActiveSnap] = await Promise.all([
        getDocs(query(collection(db, 'Companies', cc, 'Inventory_Lists'), where("is_deleted", "==", false))),
        getDocs(collection(db, 'Companies', cc, 'BOM')),
        getDocs(query(collection(db, 'Companies', cc, 'ProductionOrders'), where('created_at', '>=', startDate), where('created_at', '<', endDate))),
        getDocs(query(collection(db, 'Companies', cc, 'ProductionOrders'), where('status', 'in', ['PLANNED', 'IN_PROGRESS'])))
      ])

      let fetchedWarehouses: any[] = whSnap.docs.map(d => {
        const data = d.data() as any;
        const branchId = data.branch_id || "공통";
        const displayName = `[${branchId}] ${data.list_name}`;
        return { id: d.id, name: displayName, ...data, branch_id: branchId }
      })
      
      const isMaster = appUser?.rank === "대표" || appUser?.role === "master";
      const isHQView = !currentViewBranchId || currentViewBranchId === "ALL" || currentViewBranchId === "HQ";
      
      if (!isMaster || !isHQView) {
        const filterBranch = isMaster ? currentViewBranchId : (appUser?.branch || "공통");
        fetchedWarehouses = fetchedWarehouses.filter(w => 
          w.branch_id === "공통" || w.branch_id === filterBranch
        );
      }

      const getPriority = (branchId: string) => {
        if (branchId === '공통' || branchId === '공용') return 1;
        if (branchId === '본사' || branchId === 'HQ') return 2;
        return 3;
      };

      fetchedWarehouses.sort((a, b) => {
        const pA = getPriority(a.branch_id);
        const pB = getPriority(b.branch_id);
        if (pA !== pB) return pA - pB;
        if (pA === 3 && a.branch_id !== b.branch_id) {
          return a.branch_id.localeCompare(b.branch_id);
        }
        const aName = a.name.split('] ')[1] || a.name;
        const bName = b.name.split('] ')[1] || b.name;
        return aName.localeCompare(bName);
      });
      setWarehouses(fetchedWarehouses)

      const bomsData = bomSnap.docs.map(d => ({ id: d.id, ...d.data() }))
      bomsData.sort((a: any, b: any) => (b.created_at?.toMillis?.() || 0) - (a.created_at?.toMillis?.() || 0))
      setBoms(bomsData)

      // 두 쿼리 결과 병합 및 ID 기준 중복 제거 (Hybrid Read)
      const orderMap = new Map<string, any>()
      orderRangeSnap.docs.forEach(d => orderMap.set(d.id, { id: d.id, ...d.data() }))
      orderActiveSnap.docs.forEach(d => orderMap.set(d.id, { id: d.id, ...d.data() }))
      
      let ordersData = Array.from(orderMap.values())
      ordersData.sort((a: any, b: any) => (b.created_at?.toMillis?.() || 0) - (a.created_at?.toMillis?.() || 0))
      
      // 지점별 권한 필터링 (대표/이사가 아니면 본인 지점 창고의 생산지시만)
      if (!isDirectorOrAbove) {
        const myWIds = fetchedWarehouses.filter(w => !w.branch_id || w.branch_id === myBranch || w.branch_id === 'ALL').map((w: any) => w.id)
        if (myWIds.length > 0) ordersData = ordersData.filter(o => myWIds.includes(o.warehouse_id))
      }
      setOrders(ordersData)
    } catch (err) {
      console.error("Production loadAll error:", err)
      toast.error("생산 데이터 로드 중 오류가 발생했습니다.")
    } finally {
      setLoading(false)
    }
  }

  const handleBomAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    const validMaterials = bomForm.materials.filter(m => m.name && m.qty)
    if (!bomForm.product_name || validMaterials.length === 0) { toast.error('제품명과 최소 1개 자재를 입력해주세요.'); return }
    if (bomForm.warehouse_ids.length === 0) { toast.error('창고를 1개 이상 선택해주세요.'); return }
    
    try {
      const cc = appUser!.company_code
      const isAll = bomForm.warehouse_ids.includes('ALL')
      const whNames = isAll ? '전체 공용' : warehouses.filter(w => bomForm.warehouse_ids.includes(w.id)).map(w => w.name).join(', ')
      
      await addDoc(collection(db, 'Companies', cc, 'BOM'), {
        product_name: bomForm.product_name,
        product_code: bomForm.product_code,
        unit: bomForm.unit,
        warehouse_ids: bomForm.warehouse_ids,
        warehouse_name: whNames,
        materials: validMaterials.map(m => ({ name: m.name, qty: Number(m.qty), unit: m.unit })),
        created_at: serverTimestamp(),
        created_by: appUser!.uid,
      })
      toast.success('BOM이 등록되었습니다.')
      setShowBomForm(false)
      setBomForm({ product_name: '', product_code: '', unit: '개', warehouse_ids: [], materials: [{ name: '', qty: '', unit: 'kg' }] })
      loadAll()
    } catch (e) { console.error(e); toast.error('등록 실패') }
  }

  const [orderIdempotencyKey, setOrderIdempotencyKey] = useState<string>('')
  const [processingOrderId, setProcessingOrderId] = useState<string | null>(null)

  const openOrderFormModal = () => {
    setOrderIdempotencyKey(crypto.randomUUID())
    setShowOrderForm(true)
  }

  const handleOrderCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!orderForm.bom_id || !orderForm.qty || !orderForm.planned_date || !orderForm.warehouse_id) { 
      toast.error('필수 항목(제품, 수량, 창고, 일자)을 모두 입력해주세요.')
      return 
    }
    
    const bom = boms.find(b => b.id === orderForm.bom_id)
    const requiredMaterials = bom?.materials?.map((m: any) => ({
      raw_material_id: m.name,
      raw_material_name: m.name,
      required_quantity: Number(m.qty)
    }))
    
    try {
      const { auth } = await import('@/lib/firebase');
      const token = await auth.currentUser?.getIdToken();

      const response = await fetch('/api/trade/production-orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          idempotency_key: orderIdempotencyKey || crypto.randomUUID(),
          product_id: orderForm.bom_id,
          product_name: bom?.product_name || "Unknown",
          branch_id: orderForm.warehouse_id,
          quantity: Number(orderForm.qty),
          due_date: orderForm.planned_date,
          bom_items: requiredMaterials || []
        })
      });

      if (!response.ok) {
        if (response.status === 409) {
           toast.error("이미 처리중인 요청입니다. (중복 방지)");
           return;
        }
        throw new Error('API Request Failed');
      }

      toast.success('생산지시가 성공적으로 등록되었습니다.')
      setShowOrderForm(false)
      setOrderForm({ bom_id: '', bom_name: '', qty: '', planned_date: '', warehouse_id: '', memo: '' })
      loadAll()
    } catch (e) { 
      console.error(e); 
      toast.error('생산지시 등록 중 오류가 발생했습니다.') 
    }
  }

  const handleBomMove = async (bomId: string, targetWarehouseIds: string[]) => {
    if (!targetWarehouseIds || targetWarehouseIds.length === 0) {
      toast.error('창고를 1개 이상 선택하거나 전체 공용을 선택해주세요.')
      return
    }
    try {
      const cc = appUser!.company_code
      const isAll = targetWarehouseIds.includes('ALL')
      const whNames = isAll ? '전체 공용' : warehouses.filter(w => targetWarehouseIds.includes(w.id)).map(w => w.name).join(', ')
      
      await updateDoc(doc(db, 'Companies', cc, 'BOM', bomId), {
        warehouse_ids: targetWarehouseIds,
        warehouse_name: whNames,
        updated_at: serverTimestamp()
      })
      toast.success('BOM 창고 설정이 변경되었습니다.')
      setShowMoveModal(null)
      loadAll()
    } catch (e) {
      console.error(e)
      toast.error('이동 실패')
    }
  }

  const handleOrderMove = async (orderId: string, targetWarehouseId: string) => {
    if (!targetWarehouseId) return
    try {
      const cc = appUser!.company_code
      const whName = warehouses.find(w => w.id === targetWarehouseId)?.name || ''
      await updateDoc(doc(db, 'Companies', cc, 'ProductionOrders', orderId), {
        warehouse_id: targetWarehouseId,
        warehouse_name: whName,
        updated_at: serverTimestamp()
      })
      toast.success('생산지시의 작업 창고가 변경되었습니다.')
      setShowOrderMoveModal(null)
      loadAll()
    } catch (e) {
      console.error(e)
      toast.error('창고 변경 실패')
    }
  }

  const handleStatusChange = async (order: any, currentStatus: string) => {
    const next = currentStatus === 'PLANNED' ? 'IN_PROGRESS' : currentStatus === 'IN_PROGRESS' ? 'COMPLETED' : null
    if (!next) return
    
    const cc = appUser!.company_code
    setProcessingOrderId(order.id)

    // 생산 완료 처리 시 -> API 서버로 이관 (보안 및 무결성 강화)
    if (next === 'COMPLETED') {
      const whId = order.warehouse_id
      if (!whId) {
         toast.error("창고가 지정되지 않은 생산지시입니다. 관리자에게 문의하세요.")
         setProcessingOrderId(null)
         return
      }

      toast.loading("서버에서 재고 검증 및 생산 처리 중...", { id: "production_process" })

      try {
        const { auth } = await import('@/lib/firebase');
        const token = await auth.currentUser?.getIdToken();

        const response = await fetch('/api/production/complete', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`,
            'Idempotency-Key': crypto.randomUUID()
          },
          body: JSON.stringify({
            orderId: order.id,
            companyCode: cc
          })
        })

        const result = await response.json()

        if (!response.ok) {
          throw new Error(result.error || '생산 처리 중 서버 오류가 발생했습니다.')
        }

        toast.success(`생산이 안전하게 완료되었습니다! 자재 차감 및 완제품 입고 완료.`, { id: "production_process" })
        loadAll()
      } catch (error: any) {
         console.error("생산 트랜잭션 오류:", error)
         toast.error(error.message || "생산 처리 중 오류가 발생했습니다.", { id: "production_process" })
      } finally {
        setProcessingOrderId(null)
      }
    } else {
       try {
         await updateDoc(doc(db, 'Companies', cc, 'ProductionOrders', order.id), { status: next, updated_at: serverTimestamp() })
         toast.success('생산이 시작되었습니다.')
         loadAll()
       } catch (err) {
         toast.error('상태 변경 실패')
       } finally {
         setProcessingOrderId(null)
       }
    }
  }

  const handleProductionExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    try {
      const data = await parseExcelFile(e)
      if (!data || data.length === 0) {
        toast.error("업로드할 데이터가 없습니다.")
        return
      }
      
      let successCount = 0
      const cc = appUser!.company_code
      const batch = writeBatch(db)
      
      data.forEach((row) => {
        const product_name = String(row['제품명'] || row['product_name'] || '').trim()
        const quantity = Number(row['계획수량'] || row['quantity']) || 0
        const warehouse_id = String(row['창고아이디'] || row['warehouse_id'] || '').trim()
        const status = String(row['상태'] || row['status'] || 'PLANNED').trim()

        if (product_name && quantity > 0) {
          const docRef = doc(collection(db, 'Companies', cc, 'ProductionOrders'))
          batch.set(docRef, {
            product_name,
            product_code: '', // 기본값
            warehouse_id,
            warehouse_name: warehouse_id === 'ALL' ? '전체 공용' : '',
            unit: '개',
            quantity,
            status,
            materials: [],
            created_by: appUser!.uid,
            creator_name: appUser!.user_name || '관리자',
            created_at: serverTimestamp()
          })
          successCount++
        }
      })
      
      if (successCount > 0) {
        await batch.commit()
        toast.success(`총 ${successCount}건의 데이터가 업로드되었습니다.`)
        loadAll()
      } else {
        toast.error("유효한 데이터(제품명, 계획수량)를 찾을 수 없습니다.")
      }
    } catch (err) {
      console.error(err)
      toast.error("엑셀 파일 파싱 중 오류가 발생했습니다.")
    }
  }

  const STATUS_MAP: Record<string, string> = { PLANNED: '계획(대기)', IN_PROGRESS: '생산 중', COMPLETED: '완료' }

  const downloadOrdersExcel = () => {
    const rows = orders.map(o => ({
      제품명: o.product_name,
      '생산라인/창고': o.warehouse_name || '미지정',
      계획수량: o.planned_qty,
      계획일: o.planned_date,
      상태: STATUS_MAP[o.status] || o.status,
      메모: o.memo || '',
    }))
    const ws = XLSX.utils.json_to_sheet(rows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, '생산지시')
    XLSX.writeFile(wb, `생산지시_${new Date().toISOString().slice(0,10)}.xlsx`)
    toast.success('엑셀 파일이 다운로드되었습니다.')
  }

  const filteredBoms = useMemo(() => {
    let result = isDemoMode ? [...DEMO_BOMS, ...boms] : boms;
    if (activeBomWarehouseTab !== 'all') {
      result = result.filter(b => b.warehouse_ids?.includes('ALL') || b.warehouse_ids?.includes(activeBomWarehouseTab))
    }
    if (bomSearchQuery.trim() !== '') {
      const q = bomSearchQuery.toLowerCase()
      result = result.filter(b => 
        (b.product_name || '').toLowerCase().includes(q) || 
        (b.product_code || '').toLowerCase().includes(q)
      )
    }
    return result
  }, [boms, activeBomWarehouseTab, bomSearchQuery, isDemoMode])

  return {
    appUser,
    tab,
    switchTab,
    boms:    isDemoMode ? [...DEMO_BOMS, ...boms] : boms,
    orders:  isDemoMode ? [...DEMO_PRODUCTION_ORDERS, ...orders] : orders,
    warehouses,
    loading: isDemoMode ? false : loading,

    showBomForm,
    setShowBomForm,
    showOrderForm,
    setShowOrderForm,
    openOrderFormModal,
    processingOrderId,
    showMoveModal,
    setShowMoveModal,
    moveModalSelectedIds,
    setMoveModalSelectedIds,
    showOrderMoveModal,
    setShowOrderMoveModal,
    expandedBom,
    setExpandedBom,
    activeBomWarehouseTab,
    setActiveBomWarehouseTab,
    bomSearchQuery,
    setBomSearchQuery,
    targetMonth,
    setTargetMonth,
    orderStatusFilter,
    setOrderStatusFilter,
    orderWarehouseFilter,
    setOrderWarehouseFilter,
    expandedOrderSections,
    setExpandedOrderSections,
    bomForm,
    setBomForm,
    orderForm,
    setOrderForm,
    hasCustomPermission,
    canWriteProduction,
    isDirectorOrAbove,
    handleBomAdd,
    handleOrderCreate,
    handleBomMove,
    handleOrderMove,
    handleStatusChange,
    handleProductionExcelUpload,
    loadAll,
    downloadOrdersExcel,
    filteredBoms,
    myBranch,
    snapshotData
  }
}
