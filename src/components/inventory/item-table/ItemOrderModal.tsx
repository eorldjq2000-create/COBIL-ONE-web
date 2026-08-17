"use client"

import { createPortal } from "react-dom"
import { X, FileCheck } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import type { Item } from "@/hooks/useItemTable"

interface ItemOrderModalProps {
  item: Item | null
  orderQty: string
  orderClient: string
  clients: { id: string; name: string }[]
  isSubmittingOrder: boolean
  onQuantityChange: (value: string) => void
  onClientChange: (value: string) => void
  onClose: () => void
  onSubmit: (item: Item, quantity: string, client: string) => void
}

export function ItemOrderModal({
  item,
  orderQty,
  orderClient,
  clients,
  isSubmittingOrder,
  onQuantityChange,
  onClientChange,
  onClose,
  onSubmit,
}: ItemOrderModalProps) {
  const { t } = useLanguage()

  if (!item || typeof document === "undefined") return null

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
      <div className="bg-white dark:bg-neutral-900 w-full max-w-sm rounded-2xl shadow-xl overflow-hidden animate-in zoom-in-95 border border-neutral-200 dark:border-neutral-800">
        <div className="p-5 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800/30 flex justify-between items-center">
          <h3 className="text-lg font-bold text-neutral-900 dark:text-white flex items-center gap-2">
            <FileCheck className="w-5 h-5 text-blue-500" /> {t('발주 상신')}
          </h3>
          <button
            onClick={onClose}
            className="p-1 hover:bg-neutral-200 dark:hover:bg-neutral-800 rounded-lg text-neutral-400"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label htmlFor="itemordermodal-input-1" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('발주 품목')}</label>
            <div className="text-sm font-bold text-neutral-800 dark:text-neutral-200">{item.item_name}</div>
          </div>
          <div>
            <label htmlFor="itemordermodal-input-1" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('발주 수량 *')}</label>
            <input id="itemordermodal-input-1"
              type="number"
              placeholder={t('발주할 수량 입력')}
              value={orderQty}
              onChange={e => onQuantityChange(e.target.value)}
              className="w-full p-2.5 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="itemordermodal-select-2" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('수신 거래처')}</label>
            <select id="itemordermodal-select-2"
              value={orderClient}
              onChange={e => onClientChange(e.target.value)}
              className="w-full p-2.5 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm focus:outline-none"
            >
              <option value="">{t('거래처 선택 (없음)')}</option>
              {clients.map(c => (
                <option key={c.id} value={c.name}>{c.name}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="p-4 bg-neutral-50 dark:bg-neutral-900/50 border-t border-neutral-200 dark:border-neutral-800 flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 py-2.5 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-xl text-xs font-bold"
          >
            {t('취소')}
          </button>
          <button
            onClick={() => onSubmit(item, orderQty, orderClient)}
            disabled={isSubmittingOrder}
            className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-lg disabled:opacity-50"
          >
            {isSubmittingOrder ? t('처리 중...') : t('상신 완료')}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
