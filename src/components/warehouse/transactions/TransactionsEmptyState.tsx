"use client"

import React from "react"
import { ArrowRightLeft } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"

interface TransactionsEmptyStateProps {
  loading: boolean
  selectedMonth: string
  variant?: "table" | "cards"
}

export function TransactionsEmptyState({
  loading,
  selectedMonth,
  variant = "cards",
}: TransactionsEmptyStateProps) {
  const { t } = useLanguage()

  const content = loading ? (
    <div className="py-12 text-center text-neutral-400 font-medium">
      {t("로딩 중...")}
    </div>
  ) : (
    <div className="py-16 text-center text-neutral-500 dark:text-neutral-400 flex flex-col items-center gap-3">
      <ArrowRightLeft className="w-10 h-10 text-neutral-300 dark:text-neutral-600" />
      <p className="text-lg font-medium">
        {selectedMonth === "all" ? t("전체 기간") : selectedMonth} {t("기록이 없습니다.")}
      </p>
      <p className="text-sm">{t("조건에 맞는 입출고 내역이 존재하지 않습니다.")}</p>
    </div>
  )

  if (variant === "table") {
    return (
      <tr>
        <td colSpan={8}>{content}</td>
      </tr>
    )
  }

  return content
}
