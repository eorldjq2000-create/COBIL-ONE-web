"use client";

import React, { useState } from "react"
import { PurchaseOrder, POItem } from "@/hooks/usePurchaseOrders"
import { useAuth } from "@/contexts/AuthContext"
import { usePagination } from "@/hooks/usePagination"
import Pagination from "@/components/common/Pagination"
import { useLanguage } from "@/contexts/LanguageContext"
import PurchaseOrderRow from "./table/PurchaseOrderRow"
import PurchaseOrderDetailModal from "./table/PurchaseOrderDetailModal"
import PurchaseOrderTrackingModal from "./table/PurchaseOrderTrackingModal"

interface PurchaseOrderTableProps {
  orders: PurchaseOrder[]
  searchTerm: string
  onGetItems: (poId: string) => Promise<POItem[]>
  onApprove: (po: PurchaseOrder) => Promise<boolean>
  onReserve?: (po: PurchaseOrder) => Promise<boolean>
}

export default function PurchaseOrderTable({
  orders,
  searchTerm,
  onGetItems,
  onApprove,
  onReserve,
}: PurchaseOrderTableProps) {
  const { t } = useLanguage()
  const { appUser } = { appUser: null, ...useAuth() }
  const [selectedPO, setSelectedPO] = useState<PurchaseOrder | null>(null)
  const [items, setItems] = useState<POItem[]>([])
  const [loading, setLoading] = useState(false)
  const [processing, setProcessing] = useState<Record<string, boolean>>({})
  const [trackingItem, setTrackingItem] = useState<{ po: PurchaseOrder; item: POItem } | null>(null)

  const handleViewDetails = async (po: PurchaseOrder) => {
    setSelectedPO(po)
    setLoading(true)
    setItems([])
    const poItems = await onGetItems(po.id)
    setItems(poItems)
    setLoading(false)
  }

  const handleActionClick = async (po: PurchaseOrder, action: 'approve' | 'reserve') => {
    if (!appUser) return
    setProcessing(prev => ({ ...prev, [po.id]: true }))
    if (action === 'approve') await onApprove(po)
    if (action === 'reserve' && onReserve) await onReserve(po)
    setProcessing(prev => ({ ...prev, [po.id]: false }))
  }

  const filteredOrders = orders.filter(
    po => po.po_number.toLowerCase().includes(searchTerm.toLowerCase()) || 
          po.supplier_name.toLowerCase().includes(searchTerm.toLowerCase())
  )

  const { paginatedData, currentPage, totalPages, totalCount, itemsPerPage, setCurrentPage, resetPage } = usePagination(filteredOrders, 20)

  React.useEffect(() => {
    resetPage()
  }, [searchTerm, resetPage])

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl overflow-hidden shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="bg-neutral-50 dark:bg-neutral-800/50 text-neutral-500 font-semibold text-xs border-b border-neutral-200 dark:border-neutral-800">
            <tr>
              <th className="p-4 pl-6">{t('발주 번호')}</th>
              <th className="p-4">{t('기안자/공급처')}</th>
              <th className="p-4 text-right">{t('총액')}</th>
              <th className="p-4 text-center">{t('결재 상태')}</th>
              <th className="p-4 pr-6 text-right">{t('액션')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {paginatedData.map(po => (
              <PurchaseOrderRow
                key={po.id}
                po={po}
                appUser={appUser}
                processing={processing}
                handleActionClick={handleActionClick}
                handleViewDetails={handleViewDetails}
                onReserve={onReserve}
              />
            ))}
          </tbody>
        </table>
      </div>
      
      <div className="p-4 border-t border-neutral-200 dark:border-neutral-800">
        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          totalCount={totalCount}
          itemsPerPage={itemsPerPage}
          onPageChange={setCurrentPage}
        />
      </div>

      <PurchaseOrderDetailModal
        selectedPO={selectedPO}
        setSelectedPO={setSelectedPO}
        loading={loading}
        items={items}
        onOpenTracking={(item) => selectedPO && setTrackingItem({ po: selectedPO, item })}
      />

      <PurchaseOrderTrackingModal
        trackingItem={trackingItem}
        setTrackingItem={setTrackingItem}
        appUser={appUser}
      />
    </div>
  )
}
