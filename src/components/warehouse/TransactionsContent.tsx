"use client"

import React, { useEffect } from "react"
import { useAuth } from "@/contexts/AuthContext"
import { ClipboardList, ArrowRightLeft } from "lucide-react"
import { useSearchParams } from "next/navigation"
import { useLocalizedRouter } from "@/hooks/useLocalizedRouter"
import { usePagination } from "@/hooks/usePagination"
import Pagination from "@/components/common/Pagination"
import { useLanguage } from "@/contexts/LanguageContext"
import OfflineWarningBanner from "./OfflineWarningBanner"
import { useWarehouseTransactions } from "@/hooks/useWarehouseTransactions"
import { TransactionRow } from "./TransactionRow"
import { formatKstTimestamp as formatDate } from "./transactions/types"
import { filterTransactions } from "./transactions/filterTransactions"
import { TransactionsFilterBar } from "./transactions/TransactionsFilterBar"
import { TransactionsTableHeader } from "./transactions/TransactionsTableHeader"
import { TransactionsEmptyState } from "./transactions/TransactionsEmptyState"
import { TransactionMobileCard } from "./transactions/TransactionMobileCard"
import { TransactionDetailModal } from "./transactions/TransactionDetailModal"

export default function TransactionsContent() {
  const { t } = useLanguage()
  const { appUser, currentViewBranchId } = useAuth()
  const router = useLocalizedRouter()
  const searchParams = useSearchParams()
  const highlightId = searchParams.get("highlight")
  const tParam = searchParams.get("t")

  const {
    activeHighlightId,
    setActiveHighlightId,
    transactions,
    lists,
    loading,
    searchQuery,
    setSearchQuery,
    sortDirection,
    setSortDirection,
    selectedMonth,
    setSelectedMonth,
    showTodayOnly,
    setShowTodayOnly,
    selectedListId,
    setSelectedListId,
    filterType,
    setFilterType,
    selectedDetailTx,
    setSelectedDetailTx,
  } = useWarehouseTransactions(appUser, currentViewBranchId, highlightId, tParam)

  const getWarehouseName = (tx: any) => {
    if (tx.warehouse_name) return tx.warehouse_name
    const found = lists.find(l => l.list_id === tx.list_id || l.list_id === (tx as any).warehouse_id)
    return found ? found.list_name : (t('미지정 창고') || "미지정 창고")
  }

  useEffect(() => {
    if (activeHighlightId && !loading && transactions.length > 0) {
      setTimeout(() => {
        const el = document.getElementById(`tx-${activeHighlightId}`) || document.getElementById(`tx-mobile-${activeHighlightId}`)
        if (el) el.scrollIntoView({ behavior: "smooth", block: "center" })
      }, 100)
    }
  }, [activeHighlightId, loading, transactions])

  const filteredData = filterTransactions(transactions, { selectedListId, showTodayOnly, filterType, searchQuery, sortDirection })
  const { paginatedData, currentPage, totalPages, totalCount, itemsPerPage, setCurrentPage, resetPage } = usePagination(filteredData, 20)

  useEffect(() => {
    resetPage()
  }, [searchQuery, selectedMonth, selectedListId, filterType, sortDirection])

  const hasCustomPermission = appUser?.role === 'master' || appUser?.role === 'admin' || appUser?.custom_permissions?.canViewTransactions !== false

  if (!appUser) return null
  if (!hasCustomPermission) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] p-4 text-center">
        <div className="bg-neutral-100 dark:bg-neutral-800 rounded-full p-6 mb-6">
          <ClipboardList className="w-12 h-12 text-neutral-400" />
        </div>
        <h2 className="text-2xl font-bold mb-4">{t('접근 권한이 없습니다')}</h2>
        <p className="text-neutral-500 mb-8 max-w-md">{t('이 메뉴에 접근할 수 있는 권한이 없습니다. 관리자에게 문의하세요.')}</p>
        <button onClick={() => router.push("/dashboard")} className="bg-blue-600 hover:bg-blue-700 text-white font-medium px-6 py-3 rounded-xl transition-colors">
          {t('대시보드로 돌아가기')}
        </button>
      </div>
    )
  }

  const isDataEmpty = loading || filteredData.length === 0

  return (
    <div className="w-full space-y-6">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2 text-neutral-900 dark:text-white">
            <ClipboardList className="w-6 h-6 text-blue-500" />
            {t('입출고 내역')}
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            {t('월별 및 창고별로 모든 자재의 입고 및 출고 기록을 조회합니다.')}
          </p>
        </div>
      </header>

      <OfflineWarningBanner />

      <TransactionsFilterBar
        selectedMonth={selectedMonth}
        setSelectedMonth={setSelectedMonth}
        showTodayOnly={showTodayOnly}
        setShowTodayOnly={setShowTodayOnly}
        selectedListId={selectedListId}
        setSelectedListId={setSelectedListId}
        lists={lists}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        filterType={filterType}
        setFilterType={setFilterType}
      />

      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm overflow-hidden flex flex-col">
        {/* PC Table View */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <TransactionsTableHeader
              sortDirection={sortDirection}
              onToggleSort={() => setSortDirection(prev => prev === "desc" ? "asc" : "desc")}
            />
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {isDataEmpty ? (
                <TransactionsEmptyState loading={loading} selectedMonth={selectedMonth} variant="table" />
              ) : (
                paginatedData.map(tx => (
                  <TransactionRow
                    key={tx.id}
                    tx={tx}
                    activeHighlightId={activeHighlightId}
                    onSelect={setSelectedDetailTx}
                    formatDate={formatDate}
                    getWarehouseName={getWarehouseName}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Card View */}
        <div className="block md:hidden p-4 space-y-3 bg-neutral-50/50 dark:bg-neutral-950/50 min-h-[400px]">
          {isDataEmpty ? (
            <TransactionsEmptyState loading={loading} selectedMonth={selectedMonth} variant="cards" />
          ) : (
            paginatedData.map(tx => (
              <TransactionMobileCard
                key={tx.id}
                tx={tx}
                activeHighlightId={activeHighlightId}
                formatDate={formatDate}
                getWarehouseName={getWarehouseName}
                onSelect={(selected) => {
                  if (activeHighlightId === selected.id) {
                    setActiveHighlightId(null)
                    router.replace('/warehouse/transactions', { scroll: false })
                  }
                  setSelectedDetailTx(selected)
                }}
              />
            ))
          )}
        </div>
      </div>

      <Pagination
        currentPage={currentPage}
        totalPages={totalPages}
        totalCount={totalCount}
        itemsPerPage={itemsPerPage}
        onPageChange={setCurrentPage}
      />

      <TransactionDetailModal
        selectedDetailTx={selectedDetailTx}
        onClose={() => setSelectedDetailTx(null)}
        formatDate={formatDate}
        getWarehouseName={getWarehouseName}
        onNavigateWarehouse={(listId, itemId) => router.push(`/warehouse/lists/${listId}?item=${itemId}`)}
      />
    </div>
  )
}
