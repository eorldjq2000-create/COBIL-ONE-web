"use client"

import { Minus, Plus, FileCheck, Trash2, History } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import LiquidGlassCard from "@/components/common/LiquidGlassCard"
import type { Item } from "@/hooks/useItemTable"
import { formatPackQty } from "@/lib/inventory/packUnit"

interface ItemMobileCardsProps {
  items: Item[]
  onOpenTx: (item: Item, type: "IN" | "OUT") => void
  onOpenOrder: (item: Item) => void
  onOpenDelete: (item: Item) => void
  onOpenHistory?: (item: Item) => void
}

export function ItemMobileCards({
  items,
  onOpenTx,
  onOpenOrder,
  onOpenDelete,
  onOpenHistory,
}: ItemMobileCardsProps) {
  const { t, formatCurrency } = useLanguage()

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 my-4">
      {items.map((item) => (
        <div key={item.item_id}>
          <LiquidGlassCard
            title={item.item_name}
            badge={
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                  item.quantity < (item.safety_stock || 5)
                    ? "bg-red-100 text-red-600 dark:bg-red-950/40 dark:text-red-400"
                    : "bg-emerald-100 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400"
                }`}
              >
                {item.quantity < (item.safety_stock || 5) ? t('재고부족') : t('정상재고')}
              </span>
            }
          >
            <div className="space-y-2 text-sm">
              {(item.spec || item.location || item.item_type) && (
                <div className="flex items-center flex-wrap gap-1.5 pb-1 border-b border-neutral-100 dark:border-neutral-800 text-[11px] text-neutral-500">
                  {item.item_type && (
                    <span className="px-1.5 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 font-semibold text-neutral-600 dark:text-neutral-300">
                      {item.item_type}
                    </span>
                  )}
                  {item.spec && <span>{item.spec}</span>}
                  {item.location && <span className="text-blue-500 font-medium">📍 {item.location}</span>}
                </div>
              )}
              <div className="flex justify-between items-center text-neutral-600 dark:text-neutral-300">
                <span>{t('보유 수량')}</span>
                <span className="font-extrabold text-base text-blue-600 dark:text-blue-400 font-mono">
                  {formatPackQty(
                    item.quantity,
                    item.unit,
                    (item as Item & { pack_size?: number | null }).pack_size,
                    (item as Item & { pack_unit?: string | null }).pack_unit,
                    { useGrouping: true }
                  )}
                </span>
              </div>
              <div className="flex justify-between items-center text-neutral-500 text-xs">
                <span>{t('단가')}</span>
                <span className="font-bold font-mono">{formatCurrency(item.price || 0)}</span>
              </div>
              {item.target_client && (
                <div className="flex justify-between items-center text-neutral-500 text-xs pt-1 border-t border-neutral-100 dark:border-neutral-800">
                  <span>{t('거래처')}</span>
                  <span className="font-semibold">{item.target_client}</span>
                </div>
              )}
            </div>

            {/* Mobile Action Bar */}
            <div className="mt-4 pt-3 border-t border-neutral-100 dark:border-neutral-800 flex justify-between items-center">
              <div className="flex items-center gap-2">
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    onOpenTx(item, "OUT")
                  }}
                  className="px-3 py-1.5 bg-red-50 text-red-600 dark:bg-red-900/30 dark:text-red-400 hover:bg-red-100 transition-colors rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm"
                >
                  <Minus className="w-3.5 h-3.5" /> {t('출고')}
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    onOpenTx(item, "IN")
                  }}
                  className="px-3 py-1.5 bg-green-50 text-green-600 dark:bg-green-900/30 dark:text-green-400 hover:bg-green-100 transition-colors rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm"
                >
                  <Plus className="w-3.5 h-3.5" /> {t('입고')}
                </button>
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    onOpenOrder(item)
                  }}
                  className="p-2 text-neutral-400 hover:text-blue-500 transition-colors"
                >
                  <FileCheck className="w-4.5 h-4.5" />
                </button>
                {onOpenHistory && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      onOpenHistory(item)
                    }}
                    className="p-2 text-neutral-400 hover:text-blue-500 transition-colors"
                    title={t('이력')}
                  >
                    <History className="w-4.5 h-4.5" />
                  </button>
                )}
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    onOpenDelete(item)
                  }}
                  className="p-2 text-neutral-400 hover:text-red-500 transition-colors"
                >
                  <Trash2 className="w-4.5 h-4.5" />
                </button>
              </div>
            </div>
          </LiquidGlassCard>
        </div>
      ))}
    </div>
  )
}
