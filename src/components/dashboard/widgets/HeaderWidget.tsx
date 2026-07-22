"use client";

import React from "react"
import { LucideIcon } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext";

interface HeaderWidgetProps {
  title: string
  subtitle?: string
  status?: string
  statusColor?: "blue" | "green" | "yellow" | "red" | "gray"
  icon?: LucideIcon
  담당자?: string
  마감일?: string
}

export default function HeaderWidget({
  title,
  subtitle,
  status,
  statusColor = "gray",
  icon: Icon,
  담당자,
  마감일
}: HeaderWidgetProps) {
    const { t } = useLanguage();
  const colorMap = {
    blue: "bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-900/30 dark:text-blue-300",
    green: "bg-green-100 text-green-800 border-green-200 dark:bg-green-900/30 dark:text-green-300",
    yellow: "bg-yellow-100 text-yellow-800 border-yellow-200 dark:bg-yellow-900/30 dark:text-yellow-300",
    red: "bg-red-100 text-red-800 border-red-200 dark:bg-red-900/30 dark:text-red-300",
    gray: "bg-gray-100 text-gray-800 border-gray-200 dark:bg-gray-800 dark:text-gray-300"
  }

  return (
    <div className="w-full flex flex-col gap-3 p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-sm transition-opacity duration-300 hover:opacity-95">
      <div className="flex justify-between items-start">
        <div className="flex flex-col gap-1">
          {subtitle && <span className="text-xs font-medium text-neutral-500 uppercase tracking-wider">{subtitle}</span>}
          <h2 className="text-xl font-bold tracking-tight text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
            {Icon && <Icon className="w-5 h-5 text-neutral-500" />}
            {title}
          </h2>
        </div>
        {status && (
          <span className={`px-2.5 py-1 text-xs font-semibold rounded-full border ${colorMap[statusColor]}`}>
            {status}
          </span>
        )}
      </div>

      {(담당자 || 마감일) && (
        <div className="flex flex-wrap items-center gap-4 pt-2 mt-1 border-t border-neutral-100 dark:border-neutral-800 text-sm text-neutral-600 dark:text-neutral-400">
          {담당자 && (
            <div className="flex items-center gap-1.5">
              <span className="font-medium">{t('담당자:')}</span>
              <span>{담당자}</span>
            </div>
          )}
          {마감일 && (
            <div className="flex items-center gap-1.5">
              <span className="font-medium">{t('마감일:')}</span>
              <span>{마감일}</span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
