"use client"

import React from "react"
import { ClipboardList, ArrowRightLeft, ArrowDownToLine, ArrowUpFromLine, Calendar, Package } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import { Transaction } from "@/hooks/useWarehouseTransactions"

interface TransactionRowProps {
  tx: Transaction
  activeHighlightId: string | null
  getWarehouseName: (tx: Transaction) => string
  formatDate: (timestamp: string | number | { seconds?: number; toDate?: () => Date } | null | undefined) => string
  onSelect: (tx: Transaction) => void
}

export function TransactionRow({ tx, activeHighlightId, getWarehouseName, formatDate, onSelect }: TransactionRowProps) {
  const { t } = useLanguage()
  const isProduction = tx.sub_type === '생산출고' || tx.sub_type === '생산입고' || tx.note?.includes('생산')

  return (
    <tr 
      id={`tx-${tx.id}`}
      onClick={() => onSelect(tx)}
      className={`hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition cursor-pointer ${
        activeHighlightId === tx.id 
          ? "bg-amber-50 dark:bg-amber-950/40 font-bold border-l-4 border-l-amber-500 animate-pulse" 
          : ""
      }`}
    >
      <td className="px-6 py-4 whitespace-nowrap text-sm text-neutral-500 font-mono">
        {formatDate(tx.created_at)}
      </td>
      <td className="px-6 py-4 whitespace-nowrap text-sm">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300">
          {getWarehouseName(tx)}
        </span>
      </td>
      <td className="px-6 py-4 whitespace-nowrap text-sm">
        {isProduction ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
            <Package className="w-3.5 h-3.5" />
            {tx.type === "IN" ? t('생산입고') : t('생산출고')}
          </span>
        ) : tx.type === "IN" ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
            <ArrowDownToLine className="w-3.5 h-3.5" />
            {t('입고')}
          </span>
        ) : tx.type === "OUT" ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
            <ArrowUpFromLine className="w-3.5 h-3.5" />
            {t('출고')}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
            <ArrowRightLeft className="w-3.5 h-3.5" />
            {t('수정')}
          </span>
        )}
      </td>
      <td className="px-6 py-4 text-sm font-medium text-neutral-900 dark:text-white">
        <div className="flex flex-col">
          <span>{tx.item_name || "-"}</span>
          {tx.sku_code && <span className="text-xs text-neutral-400 font-mono">{tx.sku_code}</span>}
        </div>
      </td>
      <td className="px-6 py-4 whitespace-nowrap text-sm text-right font-semibold font-mono">
        <span className={tx.type === "IN" ? "text-emerald-600 dark:text-emerald-400" : tx.type === "OUT" ? "text-blue-600 dark:text-blue-400" : "text-amber-600 dark:text-amber-400"}>
          {tx.type === "IN" ? "+" : tx.type === "OUT" ? "-" : ""}{tx.quantity}
        </span>
      </td>
      <td className="px-6 py-4 whitespace-nowrap text-sm text-neutral-600 dark:text-neutral-300">
        {tx.target || "-"}
      </td>
      <td className="px-6 py-4 whitespace-nowrap text-sm text-neutral-500">
        {tx.user_name || "-"}
      </td>
    </tr>
  )
}
