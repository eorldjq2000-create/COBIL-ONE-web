"use client"

import { ArrowDownToLine, ArrowUpFromLine } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import { Transaction } from "@/hooks/useWarehouseTransactions"

interface TransactionMobileCardProps {
  tx: Transaction
  activeHighlightId: string | null
  formatDate: (ts: string | number | { seconds?: number; toDate?: () => Date } | null | undefined) => string
  getWarehouseName: (tx: Transaction) => string
  onSelect: (tx: Transaction) => void
}

export function TransactionMobileCard({
  tx,
  activeHighlightId,
  formatDate,
  getWarehouseName,
  onSelect,
}: TransactionMobileCardProps) {
  const { t } = useLanguage()

  return (
    <div
      id={`tx-mobile-${tx.id}`}
      onClick={() => onSelect(tx)}
      className={`p-4 rounded-xl border cursor-pointer transition-colors ${
        activeHighlightId === tx.id
          ? "bg-yellow-100 border-yellow-400 dark:bg-yellow-900/30"
          : "bg-white border-neutral-200 dark:bg-neutral-900 dark:border-neutral-800"
      }`}
    >
      <div className="flex justify-between items-start mb-1">
        <div className="flex flex-col">
          <span className="text-xs text-neutral-400 font-mono mb-1">{formatDate(tx.created_at)}</span>
          <h3 className="font-bold text-neutral-900 dark:text-white text-base leading-tight">{tx.item_name}</h3>
          <span className="text-[10px] text-neutral-500 font-mono mt-0.5">{tx.sku_code || "바코드 없음"}</span>
        </div>
        <div className="flex flex-col items-end gap-2 shrink-0">
          {tx.type === "IN" ? (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-400 text-[10px] font-bold border border-green-200 dark:border-green-800">
              <ArrowDownToLine className="w-3 h-3" />
              {t('입고')}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-400 text-[10px] font-bold border border-red-200 dark:border-red-800">
              <ArrowUpFromLine className="w-3 h-3" />
              {t('출고')}
            </span>
          )}
          <span className={`font-black text-lg ${tx.type === 'IN' ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
            {tx.type === 'IN' ? '+' : '-'}{tx.quantity}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 text-sm bg-neutral-50 dark:bg-neutral-950/50 p-2.5 rounded-lg border border-neutral-100 dark:border-neutral-800">
        <div className="flex flex-col">
          <span className="text-[10px] font-bold text-neutral-400 mb-0.5">{t('소속 창고')}</span>
          <span className="font-medium text-neutral-700 dark:text-neutral-300 truncate">{getWarehouseName(tx)}</span>
        </div>
        <div className="flex flex-col">
          <span className="text-[10px] font-bold text-neutral-400 mb-0.5">{tx.type === 'IN' ? t('입고처') : t('출고처')}</span>
          <span className="font-medium text-neutral-700 dark:text-neutral-300 truncate">{tx.target || "-"}</span>
        </div>
        <div className="flex flex-col col-span-2">
          <span className="text-[10px] font-bold text-neutral-400 mb-0.5">{t('작업자')}</span>
          <span className="font-medium text-neutral-700 dark:text-neutral-300 truncate">{tx.user_name || "-"}</span>
        </div>
        {tx.memo && (
          <div className="col-span-2 flex flex-col mt-1 pt-1 border-t border-neutral-200 dark:border-neutral-800">
            <span className="text-[10px] font-bold text-neutral-400 mb-0.5">{t('메모')}</span>
            <span className="text-xs text-neutral-600 dark:text-neutral-400 break-words">{tx.memo}</span>
          </div>
        )}
      </div>
    </div>
  )
}
