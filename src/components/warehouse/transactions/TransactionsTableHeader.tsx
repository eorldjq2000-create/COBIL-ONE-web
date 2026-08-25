"use client"

import React from "react"
import { useLanguage } from "@/contexts/LanguageContext"
import ResizableTableHead from "@/components/common/ResizableTableHead"

interface TransactionsTableHeaderProps {
  sortDirection: "asc" | "desc"
  onToggleSort: () => void
  columnWidths?: Record<string, number>
  onResizeColumn?: (id: string, newWidth: number) => void
}

export function TransactionsTableHeader({
  sortDirection,
  onToggleSort,
  columnWidths,
  onResizeColumn,
}: TransactionsTableHeaderProps) {
  const { t } = useLanguage()
  const handleResize = onResizeColumn || (() => {})

  return (
    <thead className="bg-neutral-50 dark:bg-neutral-900/80 sticky top-0 border-b border-neutral-200 dark:border-neutral-800 z-10">
      <tr>
        <ResizableTableHead
          id="timestamp"
          width={columnWidths?.timestamp}
          onResize={handleResize}
          className="cursor-pointer hover:text-neutral-900 dark:hover:text-white"
        >
          <div onClick={onToggleSort} className="flex items-center gap-1">
            {t("일시")} {sortDirection === "desc" ? "↓" : "↑"}
          </div>
        </ResizableTableHead>

        <ResizableTableHead
          id="type"
          width={columnWidths?.type}
          onResize={handleResize}
        >
          {t("구분")}
        </ResizableTableHead>

        <ResizableTableHead
          id="warehouse"
          width={columnWidths?.warehouse}
          onResize={handleResize}
        >
          {t("창고")}
        </ResizableTableHead>

        <ResizableTableHead
          id="item_name"
          width={columnWidths?.item_name}
          onResize={handleResize}
        >
          {t("자재명")}
        </ResizableTableHead>

        <ResizableTableHead
          id="quantity"
          width={columnWidths?.quantity}
          onResize={handleResize}
          className="text-right"
        >
          {t("수량")}
        </ResizableTableHead>

        <ResizableTableHead
          id="target"
          width={columnWidths?.target}
          onResize={handleResize}
        >
          {t("입/출고처 (현장명)")}
        </ResizableTableHead>

        <ResizableTableHead
          id="user_name"
          width={columnWidths?.user_name}
          onResize={handleResize}
        >
          {t("작업자")}
        </ResizableTableHead>

        <ResizableTableHead
          id="memo"
          width={columnWidths?.memo}
          onResize={handleResize}
        >
          {t("메모")}
        </ResizableTableHead>
      </tr>
    </thead>
  )
}
