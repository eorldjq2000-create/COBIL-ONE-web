"use client"

import React from "react"
import { useLanguage } from "@/contexts/LanguageContext"

interface TransactionsTableHeaderProps {
  sortDirection: "asc" | "desc"
  onToggleSort: () => void
}

export function TransactionsTableHeader({
  sortDirection,
  onToggleSort,
}: TransactionsTableHeaderProps) {
  const { t } = useLanguage()

  return (
    <thead className="bg-neutral-50 dark:bg-neutral-900/80 sticky top-0 border-b border-neutral-200 dark:border-neutral-800 z-10">
      <tr>
        <th
          className="font-semibold py-4 px-6 text-neutral-500 dark:text-neutral-400 cursor-pointer hover:text-neutral-900 dark:hover:text-white transition-colors"
          onClick={onToggleSort}
        >
          <div className="flex items-center gap-1">
            {t("일시")}
            {sortDirection === "desc" ? "↓" : "↑"}
          </div>
        </th>
        <th className="font-semibold py-4 px-6 text-neutral-500 dark:text-neutral-400">{t("구분")}</th>
        <th className="font-semibold py-4 px-6 text-neutral-500 dark:text-neutral-400">{t("창고")}</th>
        <th className="font-semibold py-4 px-6 text-neutral-500 dark:text-neutral-400 w-1/4">{t("자재명")}</th>
        <th className="font-semibold py-4 px-6 text-neutral-500 dark:text-neutral-400 text-right">{t("수량")}</th>
        <th className="font-semibold py-4 px-6 text-neutral-500 dark:text-neutral-400 w-1/4">{t("입/출고처 (현장명)")}</th>
        <th className="font-semibold py-4 px-6 text-neutral-500 dark:text-neutral-400">{t("작업자")}</th>
        <th className="font-semibold py-4 px-6 text-neutral-500 dark:text-neutral-400">{t("메모")}</th>
      </tr>
    </thead>
  )
}
