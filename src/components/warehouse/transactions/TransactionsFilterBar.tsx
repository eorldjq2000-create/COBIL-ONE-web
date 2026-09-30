"use client"

import { Calendar, Package, Search } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import type { WarehouseListOption } from "./types"

interface TransactionsFilterBarProps {
  selectedMonth: string
  setSelectedMonth: (month: string) => void
  showTodayOnly: boolean
  setShowTodayOnly: (show: boolean) => void
  selectedListId: string
  setSelectedListId: (id: string) => void
  lists: WarehouseListOption[]
  searchQuery: string
  setSearchQuery: (q: string) => void
  filterType: "ALL" | "IN" | "OUT" | "PRODUCTION"
  setFilterType: (type: "ALL" | "IN" | "OUT" | "PRODUCTION") => void
}

export function TransactionsFilterBar({
  selectedMonth,
  setSelectedMonth,
  showTodayOnly,
  setShowTodayOnly,
  selectedListId,
  setSelectedListId,
  lists,
  searchQuery,
  setSearchQuery,
  filterType,
  setFilterType,
}: TransactionsFilterBarProps) {
  const { t } = useLanguage()

  const tabs: { id: "ALL" | "IN" | "OUT" | "PRODUCTION"; label: string }[] = [
    { id: "ALL", label: t("전체 내역") },
    { id: "IN", label: t("입고 내역") },
    { id: "OUT", label: t("출고 내역") },
    { id: "PRODUCTION", label: t("생산 (자동차감)") },
  ]

  return (
    <>
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-4 flex flex-col md:flex-row gap-4 items-center justify-between shadow-sm">
        <div className="flex flex-col sm:flex-row items-center gap-4 w-full md:w-auto">
          {/* Month Picker & Today Toggle */}
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <Calendar className="w-5 h-5 text-neutral-400 shrink-0" />
            <input
              type="month"
              value={selectedMonth === "all" ? "" : selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value || "all")}
              className="px-3 py-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-lg text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500 w-full sm:w-auto"
            />
            {selectedMonth !== "all" ? (
              <button
                type="button"
                onClick={() => setSelectedMonth("all")}
                className="px-2.5 py-2 text-xs font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 hover:bg-blue-100 rounded-lg border border-blue-200 dark:border-blue-800 transition-colors shrink-0"
              >
                {t("전체 기간")}
              </button>
            ) : (
              <span className="px-2.5 py-1.5 text-xs font-bold text-green-600 dark:text-green-400 bg-green-50 dark:bg-green-900/30 rounded-lg border border-green-200 dark:border-green-800 shrink-0">
                {t("전체 기간 조회 중")}
              </span>
            )}
            <label className="flex items-center gap-2 ml-1 cursor-pointer border border-neutral-300 dark:border-neutral-700 px-3 py-2 rounded-lg bg-neutral-50 dark:bg-neutral-950 transition-colors hover:bg-neutral-100 dark:hover:bg-neutral-900 shrink-0">
              <input
                type="checkbox"
                checked={showTodayOnly}
                onChange={(e) => setShowTodayOnly(e.target.checked)}
                className="w-4 h-4 text-blue-600 rounded border-gray-300"
              />
              <span className="text-sm font-medium text-neutral-700 dark:text-neutral-300 whitespace-nowrap">
                {t("당일 보기")}
              </span>
            </label>
          </div>

          {/* Warehouse Dropdown */}
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Package className="w-5 h-5 text-neutral-400" />
            <select
              value={selectedListId}
              onChange={(e) => setSelectedListId(e.target.value)}
              className="px-3 py-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-lg text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500 w-full appearance-none"
            >
              <option value="all">{t("전체 창고")}</option>
              {lists.map((list) => (
                <option key={list.list_id} value={list.list_id}>
                  {list.list_name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Search Input */}
        <div className="relative w-full md:max-w-xs shrink-0">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            placeholder={t("자재명, 현장명, 작업자 검색...")}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50 transition-shadow"
          />
        </div>
      </div>

      {/* Type Filter Tabs */}
      <div className="flex gap-1 bg-neutral-100 dark:bg-neutral-800 p-1 rounded-lg w-fit mb-4">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setFilterType(tab.id)}
            className={`px-5 py-2 rounded-md text-sm font-medium transition-all ${
              filterType === tab.id
                ? "bg-white dark:bg-neutral-900 shadow text-blue-600 scale-100"
                : "text-neutral-500 hover:text-neutral-700 scale-95"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>
    </>
  )
}
