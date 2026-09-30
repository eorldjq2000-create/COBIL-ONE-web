"use client"

import React, { useState, useEffect } from "react"
import { X, Truck } from "lucide-react"
import { PurchaseOrder, POItem } from "@/hooks/usePurchaseOrders"
import { ParcelTrackingModal } from "@/components/common/ParcelTrackingModal"
import { useLanguage } from "@/contexts/LanguageContext"
import ModalPortal from "@/components/common/ModalPortal"
import { collection, getDocs } from "firebase/firestore"
import { db } from "@/lib/firebase"

interface PurchaseOrderTrackingModalProps {
  trackingItem: { po: PurchaseOrder; item: POItem } | null
  setTrackingItem: (val: { po: PurchaseOrder; item: POItem } | null) => void
  appUser: any
}

export default function PurchaseOrderTrackingModal({
  trackingItem,
  setTrackingItem,
  appUser,
}: PurchaseOrderTrackingModalProps) {
  const { t } = useLanguage()
  const [warehouseLists, setWarehouseLists] = useState<{ id: string; list_name: string }[]>([])
  const [selectedWarehouseId, setSelectedWarehouseId] = useState("")

  useEffect(() => {
    if (!trackingItem || !appUser?.company_code) return
    const fetchWarehouses = async () => {
      try {
        const listsRef = collection(db, "Companies", appUser.company_code, "Lists")
        const listsSnap = await getDocs(listsRef)
        const warehouseData = listsSnap.docs.map((d) => ({
          id: d.id,
          list_name: d.data().list_name || "이름 없음",
        }))
        setWarehouseLists(warehouseData)
      } catch (err) {
        console.error("Failed to fetch warehouses:", err)
      }
    }
    fetchWarehouses()
  }, [trackingItem, appUser?.company_code])

  if (!trackingItem) return null

  return (
    <ModalPortal>
    <div className="fixed inset-0 bg-neutral-900/75 backdrop-blur-md z-[60] flex items-center justify-center p-4">
      {!selectedWarehouseId ? (
        <div className="bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200 dark:border-neutral-800 shadow-2xl w-full max-w-sm p-6 relative animate-in zoom-in-95 duration-200">
          <button
            onClick={() => setTrackingItem(null)}
            className="absolute top-4 right-4 p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition-colors"
          >
            <X className="w-5 h-5 text-neutral-400" />
          </button>

          <div className="flex items-center space-x-3 mb-4">
            <Truck className="w-6 h-6 text-blue-600" />
            <div>
              <h3 className="text-base font-bold text-neutral-900 dark:text-white">{t('입고 창고 선택')}</h3>
              <span className="text-xs text-neutral-400">{trackingItem.item.item_name}</span>
            </div>
          </div>

          <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-4">
            {t('입고 처리 시 자재가 추가될 창고를 먼저 선택하세요.')}
          </p>

          <select
            className="w-full bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl p-3 text-sm font-medium text-neutral-800 dark:text-neutral-200 mb-5 focus:outline-none focus:ring-2 focus:ring-blue-500"
            value={selectedWarehouseId}
            onChange={(e) => setSelectedWarehouseId(e.target.value)}
          >
            <option value="">-- {t('창고 선택')} --</option>
            {warehouseLists.map((wh) => (
              <option key={wh.id} value={wh.id}>
                {wh.list_name}
              </option>
            ))}
          </select>

          <div className="flex justify-end gap-2">
            <button
              onClick={() => setTrackingItem(null)}
              className="px-4 py-2 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 rounded-xl font-bold text-xs transition-colors"
            >
              {t('취소')}
            </button>
          </div>
        </div>
      ) : (
        <ParcelTrackingModal
          poId={trackingItem.po.id}
          itemId={trackingItem.item.item_id || ""}
          company_code={appUser?.company_code}
          itemName={trackingItem.item.item_name}
          quantity={trackingItem.item.qty}
          warehouseId={selectedWarehouseId}
          onClose={() => {
            setTrackingItem(null)
            setSelectedWarehouseId("")
          }}
        />
      )}
    </div>
    </ModalPortal>
  )
}
