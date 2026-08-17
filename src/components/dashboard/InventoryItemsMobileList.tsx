"use client"

import React from "react"
import { useLocalizedRouter } from "@/hooks/useLocalizedRouter"
import { useLanguage } from "@/contexts/LanguageContext"

import type { Item, InventoryList } from "@/hooks/mydb-dashboard/types"

interface InventoryItemsMobileListProps {
  paginatedItems: Item[]
  lists: InventoryList[]
}

export function InventoryItemsMobileList({
  paginatedItems,
  lists
}: InventoryItemsMobileListProps) {
  const { t } = useLanguage()
  const router = useLocalizedRouter()

  if (paginatedItems.length === 0) {
    return (
      <div className="block md:hidden p-4 bg-neutral-50/50 dark:bg-neutral-950/50">
        <div className="py-10 text-center text-neutral-400">{t('자재가 없습니다.')}</div>
      </div>
    )
  }

  return (
    <div className="block md:hidden p-4 space-y-3 max-h-[500px] overflow-y-auto bg-neutral-50/50 dark:bg-neutral-950/50">
      {paginatedItems.map(item => {
        const listName = lists.find(l => l.list_id === item.list_id)?.list_name || "-"
        const today = new Date()
        today.setHours(0, 0, 0, 0)
        const isExpired = item.expiration_date && new Date(item.expiration_date) < today
        const isExpiring = item.expiration_date && !isExpired && Math.ceil((new Date(item.expiration_date).getTime() - today.getTime()) / (1000 * 60 * 60 * 24)) <= 30
        const displayStatus = isExpired ? "만료됨" : (isExpiring ? "임박" : (item.status || "정상"))
        const statusColor =
          displayStatus === "정상" ? "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400" :
          displayStatus === "부족" ? "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-400 animate-pulse" :
          displayStatus === "임박" ? "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400 animate-pulse" :
          displayStatus === "만료됨" ? "bg-slate-100 text-slate-600 dark:bg-slate-800/40 dark:text-slate-400" :
          "bg-gray-100 text-gray-700 dark:bg-gray-900/40 dark:text-gray-400"

        return (
          <div 
            key={`mobile-${item.list_id}_${item.item_id}`} 
            onClick={() => item.list_id && router.push(`/warehouse/lists/${item.list_id}?item=${item.item_id}`)}
            className="bg-white dark:bg-neutral-900 p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 shadow-sm flex flex-col gap-3 cursor-pointer hover:border-blue-400 transition-colors"
          >
            <div className="flex justify-between items-start gap-2">
              <div className="flex-1 min-w-0">
                <h3 className="font-bold text-neutral-900 dark:text-white text-base truncate">{item.item_name}</h3>
                <div className="text-xs text-neutral-500 font-mono mt-0.5 truncate">{item.sku_code || "바코드 없음"}</div>
              </div>
              <span className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] font-bold ${statusColor}`}>
                {displayStatus}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-sm bg-neutral-50 dark:bg-neutral-950/50 p-2.5 rounded-lg border border-neutral-100 dark:border-neutral-800">
              <div className="flex flex-col">
                <span className="text-[10px] font-bold text-neutral-400 mb-0.5">{t('안전재고')}</span>
                <span className="font-semibold text-neutral-700 dark:text-neutral-300">{item.safety_stock} {item.unit}</span>
              </div>
              <div className="flex flex-col">
                <span className="text-[10px] font-bold text-neutral-400 mb-0.5">{t('창고')}</span>
                <span className="font-semibold text-neutral-700 dark:text-neutral-300 truncate">{listName}</span>
              </div>
            </div>

            <div className="flex items-baseline justify-end gap-1 mt-1">
              <span className="text-2xl font-black text-neutral-900 dark:text-white">{item.quantity}</span>
              <span className="text-sm font-bold text-neutral-500">{item.unit}</span>
            </div>
          </div>
        )
      })}
    </div>
  )
}
