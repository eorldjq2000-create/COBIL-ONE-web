"use client"

import { Sparkles, Printer, Download } from "lucide-react"
import LowStockAlerts from "@/components/dashboard/LowStockAlerts"
import InventoryStatusRatioCard from "@/components/dashboard/inventoryTab/InventoryStatusRatioCard"

import ExpiringItemsAlerts from "@/components/dashboard/ExpiringItemsAlerts"
import InventoryItemsTable from "@/components/dashboard/InventoryItemsTable"
import { useLanguage } from "@/contexts/LanguageContext"

import type { Item, InventoryList, InventorySortColumn } from "@/hooks/mydb-dashboard/types"

interface InventoryTabProps {
  isCEO: boolean
  greetingMessage: string
  lists: InventoryList[]
  listCounts: Record<string, number>
  allItems: Item[]
  isDownloading: boolean
  setIsPrintModalOpen: (val: boolean) => void
  handleDownloadBackup: () => void
  lowStockItems: Item[]
  expiringItems: Item[]
  allItemsSearch: string
  setAllItemsSearch: (val: string) => void
  paginatedItems: Item[]
  handleSort: (col: InventorySortColumn) => void
  sortColumn: InventorySortColumn
  sortDirection: "asc" | "desc"
  totalPages: number
  currentPage: number
  setCurrentPage: (updater: number | ((p: number) => number)) => void
  totalCount?: number
  itemsPerPage?: number
}

export default function InventoryTab({
  isCEO,
  greetingMessage,
  lists,
  listCounts,
  allItems,
  isDownloading,
  setIsPrintModalOpen,
  handleDownloadBackup,
  lowStockItems,
  expiringItems,
  allItemsSearch,
  setAllItemsSearch,
  paginatedItems,
  handleSort,
  sortColumn,
  sortDirection,
  totalPages,
  currentPage,
  setCurrentPage,
  totalCount,
  itemsPerPage
}: InventoryTabProps) {
  const { t } = useLanguage()
  const resolvedTotalCount = totalCount !== undefined ? totalCount : allItems.length
  const resolvedItemsPerPage = itemsPerPage !== undefined ? itemsPerPage : 50

  return (
    <div className="space-y-6">
      {/* Greeting Box */}
      {isCEO && greetingMessage && (
        <div className="bg-gradient-to-r from-blue-500 to-indigo-600 rounded-2xl p-6 text-white shadow-md relative overflow-hidden flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="z-10 space-y-2">
            <h2 className="text-xl font-bold flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-yellow-300" />
              {greetingMessage}
            </h2>
            <p className="text-xs text-blue-100">
              {t('wh.syncMessage') || `실시간 회사 재고 상태 분석을 시작합니다. 전체 ${lists.length}개 창고 정보가 연동되었습니다.`}
            </p>
          </div>
          <div className="z-10 flex gap-2 shrink-0">
            <button
              onClick={() => setIsPrintModalOpen(true)}
              className="flex items-center gap-2 bg-white/10 hover:bg-white/20 text-white border border-white/20 px-4 py-2.5 rounded-xl text-xs font-bold transition-all"
            >
              <Printer className="w-4 h-4" />
              {t('wh.print') || "창고 인쇄하기"}
            </button>
            <button
              onClick={handleDownloadBackup}
              disabled={isDownloading}
              className="flex items-center gap-2 bg-white text-blue-600 hover:bg-blue-50 px-4 py-2.5 rounded-xl text-xs font-black transition-all shadow-md disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              {isDownloading ? (t('wh.downloading') || "다운로드 중...") : (t('wh.backup') || "전체 창고 백업")}
            </button>
          </div>
        </div>
      )}

      {/* CEO Statistics & Analytics */}
      {isCEO && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm flex flex-col justify-between space-y-6">
            <div>
              <h2 className="text-lg font-bold text-neutral-900 dark:text-white">{t('wh.statTitle') || "실시간 창고 데이터 종합"}</h2>
              <p className="text-xs text-neutral-400">{t('wh.statDesc') || "지점별 인벤토리 및 모니터링 현황"}</p>
            </div>
            
            <div className="grid grid-cols-2 gap-4">
              <div className="bg-neutral-50 dark:bg-neutral-950 p-4 rounded-xl border border-neutral-200/50 dark:border-neutral-850">
                <span className="text-xs text-neutral-400 block mb-1">{t('wh.totalWarehouses') || "총 창고 수"}</span>
                <span className="text-2xl font-black text-neutral-800 dark:text-white">{lists.length}{t('wh.unitCount') || "개"}</span>
              </div>
              <div className="bg-neutral-50 dark:bg-neutral-950 p-4 rounded-xl border border-neutral-200/50 dark:border-neutral-850">
                <span className="text-xs text-neutral-400 block mb-1">{t('wh.totalItems') || "총 자재 종류"}</span>
                <span className="text-2xl font-black text-neutral-800 dark:text-white">{allItems.length}{t('wh.unitTypes') || "종"}</span>
              </div>
            </div>

            <div className="space-y-3">
              <label className="text-xs font-bold text-neutral-400 block uppercase">{t('wh.distribution') || "보유 자재 수량 분포"}</label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-[140px] overflow-y-auto">
                {lists.map(list => {
                  const count = listCounts[list.list_id] || 0
                  return (
                    <div key={list.list_id} className="p-3 bg-neutral-50 dark:bg-neutral-950/50 rounded-lg border border-neutral-100 dark:border-neutral-850 flex items-center justify-between text-xs">
                      <span className="font-semibold text-neutral-600 dark:text-neutral-400 truncate max-w-[80px]">{list.list_name}</span>
                      <span className="font-mono text-neutral-800 dark:text-white font-bold">{count}{t('wh.unitTypes') || "종"}</span>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>

          <InventoryStatusRatioCard allItems={allItems} />
        </section>
      )}

      {/* Low Stock & Expiring Alerts Grid */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <LowStockAlerts lowStockItems={lowStockItems} lists={lists} />
        <ExpiringItemsAlerts expiringItems={expiringItems} lists={lists} />
      </section>

      {/* Inventory Items Master Table */}
      <section>
        <InventoryItemsTable
          allItemsSearch={allItemsSearch}
          setAllItemsSearch={setAllItemsSearch}
          paginatedItems={paginatedItems}
          lists={lists}
          handleSort={handleSort}
          sortColumn={sortColumn}
          sortDirection={sortDirection}
          totalPages={totalPages}
          currentPage={currentPage}
          setCurrentPage={setCurrentPage}
          totalCount={resolvedTotalCount}
          itemsPerPage={resolvedItemsPerPage}
        />
      </section>
    </div>
  )
}
