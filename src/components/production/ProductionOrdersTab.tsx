"use client"

import React, { useRef } from 'react'
import { OrderFormType } from "@/hooks/useProduction"
import ProductionOrdersHeader from "./orders/ProductionOrdersHeader"
import ProductionOrderWarehouseGroup from "./orders/ProductionOrderWarehouseGroup"
import ProductionOrderFormModal from "./orders/ProductionOrderFormModal"
import ProductionOrderMoveModal from "./orders/ProductionOrderMoveModal"

interface ProductionOrdersTabProps {
  orders: any[]
  warehouses: any[]
  orderStatusFilter: string
  setOrderStatusFilter: (v: string) => void
  orderWarehouseFilter: string
  setOrderWarehouseFilter: (v: string) => void
  expandedOrderSections: Record<string, boolean>
  setExpandedOrderSections: React.Dispatch<React.SetStateAction<Record<string, boolean>>>
  handleStatusChange: (order: any, currentStatus: string) => void
  showOrderForm: boolean
  setShowOrderForm: (v: boolean) => void
  orderForm: OrderFormType
  setOrderForm: React.Dispatch<React.SetStateAction<OrderFormType>>
  handleOrderCreate: (e: React.FormEvent) => void
  boms: any[]
  showOrderMoveModal: { id: string, current_warehouse: string } | null
  setShowOrderMoveModal: (v: any) => void
  handleOrderMove: (orderId: string, warehouseId: string) => void
  handleProductionExcelUpload: (e: React.ChangeEvent<HTMLInputElement>) => void
  downloadOrdersExcel: () => void
  targetMonth: string
  setTargetMonth: (v: string) => void
}

export default function ProductionOrdersTab({
  orders,
  warehouses,
  orderStatusFilter,
  setOrderStatusFilter,
  orderWarehouseFilter,
  setOrderWarehouseFilter,
  expandedOrderSections,
  setExpandedOrderSections,
  handleStatusChange,
  showOrderForm,
  setShowOrderForm,
  orderForm,
  setOrderForm,
  handleOrderCreate,
  boms,
  showOrderMoveModal,
  setShowOrderMoveModal,
  handleOrderMove,
  handleProductionExcelUpload,
  downloadOrdersExcel,
  targetMonth,
  setTargetMonth
}: ProductionOrdersTabProps) {

  const fileInputRef = useRef<HTMLInputElement>(null)

  // 필터링
  const filteredOrders = orders.filter(o => {
    if (orderStatusFilter !== 'all' && o.status !== orderStatusFilter) return false
    if (orderWarehouseFilter !== 'all' && o.warehouse_id !== orderWarehouseFilter) return false
    return true
  })

  // 생산지시에 등장하는 창고들
  const orderWarehouses = Array.from(new Set(orders.map(o => o.warehouse_id).filter(Boolean)))
  const getWarehouseName = (id: string) => warehouses.find(w => w.id === id)?.name || id || '미지정'

  // 생산지시를 창고별로 그룹핑
  const grouped: Record<string, typeof orders> = {}
  if (orderWarehouseFilter !== 'all') {
    grouped[orderWarehouseFilter] = filteredOrders
  } else {
    filteredOrders.forEach(o => {
      const key = o.warehouse_id || '__none__'
      if (!grouped[key]) grouped[key] = []
      grouped[key].push(o)
    })
  }

  return (
    <div className="space-y-4">
      <ProductionOrdersHeader
        onOpenOrderForm={() => setShowOrderForm(true)}
        fileInputRef={fileInputRef}
        handleProductionExcelUpload={handleProductionExcelUpload}
        downloadOrdersExcel={downloadOrdersExcel}
        targetMonth={targetMonth}
        setTargetMonth={setTargetMonth}
        orderStatusFilter={orderStatusFilter}
        setOrderStatusFilter={setOrderStatusFilter}
        orderWarehouseFilter={orderWarehouseFilter}
        setOrderWarehouseFilter={setOrderWarehouseFilter}
        orderWarehouses={orderWarehouses}
        getWarehouseName={getWarehouseName}
        totalCount={filteredOrders.length}
      />

      {/* 창고생산라인별 섹션 */}
      {filteredOrders.length === 0 ? (
        <div className="py-12 text-center text-gray-400">조건에 맞는 생산지시 내역이 없습니다.</div>
      ) : (
        Object.entries(grouped).map(([warehouseId, groupOrders]) => {
          const isExpanded = expandedOrderSections[warehouseId] !== false
          return (
            <ProductionOrderWarehouseGroup
              key={warehouseId}
              warehouseId={warehouseId}
              groupOrders={groupOrders}
              warehouses={warehouses}
              isExpanded={isExpanded}
              onToggleExpand={() => setExpandedOrderSections(prev => ({ ...prev, [warehouseId]: !isExpanded }))}
              setShowOrderMoveModal={setShowOrderMoveModal}
              handleStatusChange={handleStatusChange}
            />
          )
        })
      )}

      {/* 생산지시 발령 모달 */}
      <ProductionOrderFormModal
        showOrderForm={showOrderForm}
        setShowOrderForm={setShowOrderForm}
        orderForm={orderForm}
        setOrderForm={setOrderForm}
        handleOrderCreate={handleOrderCreate}
        warehouses={warehouses}
        boms={boms}
      />

      {/* 생산지시 작업 창고 변경 모달 */}
      <ProductionOrderMoveModal
        showOrderMoveModal={showOrderMoveModal}
        setShowOrderMoveModal={setShowOrderMoveModal}
        handleOrderMove={handleOrderMove}
        warehouses={warehouses}
      />
    </div>
  )
}
