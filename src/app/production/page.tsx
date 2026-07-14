"use client"

import React, { Suspense } from 'react'
import SubscriptionGuard from "@/components/SubscriptionGuard"
import { useProduction } from '@/hooks/useProduction'
import { Lock } from "lucide-react"

import BomDesignTab from "@/components/production/BomDesignTab"
import ProductionOrdersTab from "@/components/production/ProductionOrdersTab"

function ProductionContent() {
  const {
    appUser,
    tab,
    switchTab,
    boms,
    orders,
    warehouses,
    loading,
    showBomForm,
    setShowBomForm,
    showOrderForm,
    setShowOrderForm,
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
    handleBomAdd,
    handleOrderCreate,
    handleBomMove,
    handleOrderMove,
    handleStatusChange,
    handleProductionExcelUpload,
    downloadOrdersExcel,
    filteredBoms,
    hasCustomPermission
  } = useProduction()

  if (appUser && !hasCustomPermission) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] p-8 text-center bg-gray-50 dark:bg-neutral-900 rounded-xl m-4">
        <Lock className="w-16 h-16 text-neutral-300 dark:text-neutral-700 mb-4" />
        <h2 className="text-xl font-bold text-neutral-800 dark:text-white mb-2">접근 권한이 없습니다</h2>
        <p className="text-neutral-500 dark:text-neutral-400">
          이 메뉴를 열람할 권한이 부여되지 않았습니다.<br/>
          대표자(마스터) 또는 관리자에게 권한 부여를 요청해 주세요.
        </p>
      </div>
    )
  }

  return (
    <SubscriptionGuard moduleId="production" moduleName="생산 & 다단계 BOM">
      <div className="p-4 md:p-6 w-full max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <h1 className="text-2xl font-black text-gray-900 dark:text-white">생산 & 다단계 BOM 설계</h1>
            <p className="text-xs text-gray-500 mt-1">제품별 투입 자재 레시피(BOM)를 설계하고 실시간 공정지시 및 완제품 입출고를 연동합니다.</p>
          </div>
        </div>

        {/* 탭 네비게이션 */}
        <div className="flex bg-gray-100 dark:bg-neutral-950 p-1 rounded-lg border border-gray-200 dark:border-neutral-850 w-fit">
          {(['bom', 'orders'] as const).map(t => (
            <button 
              key={t} 
              onClick={() => switchTab(t)}
              className={`px-5 py-2 rounded-md text-sm font-medium transition-all ${tab === t ? 'bg-white dark:bg-neutral-900 shadow text-indigo-600 scale-100' : 'text-gray-500 hover:text-gray-700 scale-95'}`}
            >
              {t === 'bom' ? '📋 BOM (폴더 관리)' : '🏭 생산지시 현황'}
            </button>
          ))}
        </div>

        {/* 탭 영역 분기 조립 */}
        {tab === 'bom' && (
          <BomDesignTab
            boms={boms}
            warehouses={warehouses}
            loading={loading}
            bomSearchQuery={bomSearchQuery}
            setBomSearchQuery={setBomSearchQuery}
            activeBomWarehouseTab={activeBomWarehouseTab}
            setActiveBomWarehouseTab={setActiveBomWarehouseTab}
            filteredBoms={filteredBoms}
            expandedBom={expandedBom}
            setExpandedBom={setExpandedBom}
            showBomForm={showBomForm}
            setShowBomForm={setShowBomForm}
            bomForm={bomForm}
            setBomForm={setBomForm}
            handleBomAdd={handleBomAdd}
            showMoveModal={showMoveModal}
            setShowMoveModal={setShowMoveModal}
            moveModalSelectedIds={moveModalSelectedIds}
            setMoveModalSelectedIds={setMoveModalSelectedIds}
            handleBomMove={handleBomMove}
          />
        )}

        {tab === 'orders' && (
          <ProductionOrdersTab
            orders={orders}
            warehouses={warehouses}
            orderStatusFilter={orderStatusFilter}
            setOrderStatusFilter={setOrderStatusFilter}
            orderWarehouseFilter={orderWarehouseFilter}
            setOrderWarehouseFilter={setOrderWarehouseFilter}
            expandedOrderSections={expandedOrderSections}
            setExpandedOrderSections={setExpandedOrderSections}
            handleStatusChange={handleStatusChange}
            showOrderForm={showOrderForm}
            setShowOrderForm={setShowOrderForm}
            orderForm={orderForm}
            setOrderForm={setOrderForm}
            handleOrderCreate={handleOrderCreate}
            boms={boms}
            showOrderMoveModal={showOrderMoveModal}
            setShowOrderMoveModal={setShowOrderMoveModal}
            handleOrderMove={handleOrderMove}
            handleProductionExcelUpload={handleProductionExcelUpload}
            downloadOrdersExcel={downloadOrdersExcel}
          />
        )}
      </div>
    </SubscriptionGuard>
  )
}

export default function ProductionModule() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">로딩 중...</div>}>
      <ProductionContent />
    </Suspense>
  )
}
