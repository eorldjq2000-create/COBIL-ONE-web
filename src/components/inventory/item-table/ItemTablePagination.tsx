"use client"

import { useLanguage } from "@/contexts/LanguageContext"

interface ItemTablePaginationProps {
  currentPage: number
  totalPages: number
  totalCount: number
  itemsPerPage: number
  onPageChange: (pageOrUpdater: number | ((prev: number) => number)) => void
}

export function ItemTablePagination({
  currentPage,
  totalPages,
  totalCount,
  itemsPerPage,
  onPageChange,
}: ItemTablePaginationProps) {
  const { t } = useLanguage()

  if (totalPages <= 1) return null

  return (
    <div className="border border-neutral-200 dark:border-neutral-800 p-4 mt-4 rounded-xl flex items-center justify-between bg-white dark:bg-neutral-900 shadow-sm">
      <span className="text-sm font-bold text-neutral-500 dark:text-neutral-400">
        {t('총')} {totalCount}{t('개 중')} {(currentPage - 1) * itemsPerPage + 1}-{Math.min(currentPage * itemsPerPage, totalCount)}
      </span>
      <div className="flex items-center gap-2">
        <button
          onClick={() => onPageChange(p => Math.max(1, p - 1))}
          disabled={currentPage === 1}
          className="px-3.5 py-2 text-xs font-bold border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-850 text-neutral-700 dark:text-neutral-300 disabled:opacity-50 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors shadow-sm"
        >
          {t('이전')}
        </button>
        <span className="text-sm font-bold text-neutral-900 dark:text-white px-3">
          {currentPage} / {totalPages}
        </span>
        <button
          onClick={() => onPageChange(p => Math.min(totalPages, p + 1))}
          disabled={currentPage === totalPages}
          className="px-3.5 py-2 text-xs font-bold border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-850 text-neutral-700 dark:text-neutral-300 disabled:opacity-50 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors shadow-sm"
        >
          {t('다음')}
        </button>
      </div>
    </div>
  )
}
