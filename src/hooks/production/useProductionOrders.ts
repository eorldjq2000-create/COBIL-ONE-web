"use client"

import { useState, useMemo } from 'react'
import { db } from '@/lib/firebase'
import { 
  collection, 
  serverTimestamp 
} from 'firebase/firestore'
import { toast } from 'sonner'
import { AppUser } from '@/contexts/AuthContext'
import { parseExcelFile } from '@/lib/excelUtils'
import { DEMO_PRODUCTION_ORDERS } from '@/lib/demoData'

export interface OrderFormType {
  bom_id: string
  bom_name: string
  qty: string
  planned_date: string
  warehouse_id: string
  memo: string
}

export function useProductionOrders(
  appUser: AppUser | null,
  boms: any[],
  warehouses: any[],
  apiFetch: any,
  isDemoMode: boolean,
  loadAll: () => Promise<void>
) {
  const [orders, setOrders] = useState<any[]>([])
  const [showOrderForm, setShowOrderForm] = useState(false)
  const [showOrderMoveModal, setShowOrderMoveModal] = useState<{ id: string, current_warehouse: string } | null>(null)
  const [orderIdempotencyKey, setOrderIdempotencyKey] = useState<string>('')
  const [processingOrderId, setProcessingOrderId] = useState<string | null>(null)

  const [orderForm, setOrderForm] = useState<OrderFormType>({ 
    bom_id: '', 
    bom_name: '', 
    qty: '', 
    planned_date: '', 
    warehouse_id: '', 
    memo: '' 
  })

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
      const response = await apiFetch('/api/trade/production-orders', {
        method: 'POST',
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
      await loadAll()
    } catch (e) { 
      console.error(e); 
      toast.error('생산지시 등록 중 오류가 발생했습니다.') 
    }
  }

  const handleOrderMove = async (orderId: string, targetWarehouseId: string) => {
    if (!targetWarehouseId) return
    try {
      const whName = warehouses.find(w => w.id === targetWarehouseId)?.name || ''
      const res = await apiFetch('/api/production/orders', {
        method: 'PATCH',
        body: JSON.stringify({
          orderId,
          action: 'move',
          targetWarehouseId,
          targetWarehouseName: whName
        })
      })
      if (!res.ok) {
        const errData = await res.json()
        throw new Error(errData.error || '창고 변경 실패')
      }
      toast.success('생산지시의 작업 창고가 변경되었습니다.')
      setShowOrderMoveModal(null)
      await loadAll()
    } catch (e: any) {
      console.error(e)
      toast.error(e.message || '창고 변경 실패')
    }
  }

  const handleStatusChange = async (order: any, currentStatus: string) => {
    const next = currentStatus === 'PLANNED' ? 'IN_PROGRESS' : currentStatus === 'IN_PROGRESS' ? 'COMPLETED' : null
    if (!next) return
    
    const cc = appUser!.company_code
    setProcessingOrderId(order.id)

    if (next === 'COMPLETED') {
      const whId = order.warehouse_id
      if (!whId) {
         toast.error("창고가 지정되지 않은 생산지시입니다. 관리자에게 문의하세요.")
         setProcessingOrderId(null)
         return
      }

      toast.loading("서버에서 재고 검증 및 생산 처리 중...", { id: "production_process" })

      try {
        const response = await apiFetch('/api/production/complete', {
          method: 'POST',
          headers: {
            'Idempotency-Key': crypto.randomUUID()
          },
          body: JSON.stringify({
            orderId: order.id,
            company_code: cc
          })
        })

        const result = await response.json()

        if (!response.ok) {
          throw new Error(result.error || '생산 처리 중 서버 오류가 발생했습니다.')
        }

        toast.success(`생산이 안전하게 완료되었습니다! 자재 차감 및 완제품 입고 완료.`, { id: "production_process" })
        await loadAll()
      } catch (error: any) {
         console.error("생산 트랜잭션 오류:", error)
         toast.error(error.message || "생산 처리 중 오류가 발생했습니다.", { id: "production_process" })
      } finally {
        setProcessingOrderId(null)
      }
    } else {
       try {
         const res = await apiFetch('/api/production/orders', {
           method: 'PATCH',
           body: JSON.stringify({
             orderId: order.id,
             action: 'start'
           })
         })
         if (!res.ok) {
           const errData = await res.json()
           throw new Error(errData.error || '상태 변경 실패')
         }
         toast.success('생산이 시작되었습니다.')
         await loadAll()
       } catch (err: any) {
         toast.error(err.message || '상태 변경 실패')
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
      
      const itemsToUpload: any[] = []
      
      data.forEach((row) => {
        const product_name = String(row['제품명'] || row['product_name'] || '').trim()
        const quantity = Number(row['계획수량'] || row['quantity']) || 0
        const warehouse_id = String(row['창고아이디'] || row['warehouse_id'] || '').trim()
        const status = String(row['상태'] || row['status'] || 'PLANNED').trim()

        if (product_name && quantity > 0) {
          itemsToUpload.push({
            product_name,
            quantity,
            warehouse_id,
            status
          })
        }
      })
      
      if (itemsToUpload.length > 0) {
        const res = await apiFetch('/api/production/orders', {
          method: 'POST',
          body: JSON.stringify({ items: itemsToUpload })
        })
        if (!res.ok) {
          const errData = await res.json()
          throw new Error(errData.error || '엑셀 업로드 실패')
        }
        const result = await res.json()
        toast.success(`총 ${result.count}건의 데이터가 업로드되었습니다.`)
        await loadAll()
      } else {
        toast.error("유효한 데이터(제품명, 계획수량)를 찾을 수 없습니다.")
      }
    } catch (err: any) {
      console.error(err)
      toast.error(err.message || "엑셀 파일 파싱 중 오류가 발생했습니다.")
    }
  }

  const STATUS_MAP: Record<string, string> = { PLANNED: '계획(대기)', IN_PROGRESS: '생산 중', COMPLETED: '완료' }

  const downloadOrdersExcel = async () => {
    const XLSX = await import('xlsx')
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

  return {
    orders: isDemoMode ? [...DEMO_PRODUCTION_ORDERS, ...orders] : orders,
    setOrders,
    showOrderForm,
    setShowOrderForm,
    showOrderMoveModal,
    setShowOrderMoveModal,
    processingOrderId,
    orderForm,
    setOrderForm,
    openOrderFormModal,
    handleOrderCreate,
    handleOrderMove,
    handleStatusChange,
    handleProductionExcelUpload,
    downloadOrdersExcel
  }
}
