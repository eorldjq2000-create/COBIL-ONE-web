"use client"

import { createPortal } from "react-dom"
import { useLanguage } from "@/contexts/LanguageContext"
import type { Item } from "@/hooks/useItemTable"

interface ItemDeleteModalProps {
  item: Item | null
  onClose: () => void
  onDelete: (item: Item) => void
}

export function ItemDeleteModal({ item, onClose, onDelete }: ItemDeleteModalProps) {
  const { t } = useLanguage()

  if (!item || typeof document === "undefined") return null

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
      <div className="bg-white dark:bg-neutral-900 w-full max-w-sm rounded-2xl shadow-xl overflow-hidden border border-neutral-200 dark:border-neutral-800 p-5 space-y-4">
        <h3 className="text-lg font-bold text-neutral-900 dark:text-white">{t('자재 삭제')}</h3>
        <p className="text-sm text-neutral-500 leading-relaxed">
          {t('정말로')}<strong>"{item.item_name}"</strong> {t('자재를 삭제하시겠습니까?')}<br />
          {t('이 작업은 되돌릴 수 없습니다.')}
        </p>
        <div className="flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 py-2.5 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 rounded-xl text-xs font-bold"
          >
            {t('취소')}
          </button>
          <button
            onClick={() => onDelete(item)}
            className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold shadow-lg"
          >
            {t('삭제')}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
