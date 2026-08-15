"use client"

import { useState } from 'react'
import { AppUser } from '@/contexts/AuthContext'
import { DEMO_PRODUCTION_ORDERS } from '@/lib/demoData'
import { OrderFormType } from './orders/types'
import { useProductionOrderActions } from './orders/useProductionOrderActions'
import { useProductionExcel } from './orders/useProductionExcel'

export type { OrderFormType }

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

  const {
    processingOrderId,
    handleOrderCreate,
    handleOrderMove,
    handleStatusChange
  } = useProductionOrderActions({
    appUser,
    boms,
    warehouses,
    apiFetch,
    loadAll,
    orderForm,
    setOrderForm,
    setShowOrderForm,
    setShowOrderMoveModal,
    orderIdempotencyKey
  })

  const {
    handleProductionExcelUpload,
    downloadOrdersExcel
  } = useProductionExcel({
    orders,
    apiFetch,
    loadAll
  })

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
