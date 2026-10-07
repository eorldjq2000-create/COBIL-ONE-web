"use client"

import React, { useEffect, useMemo } from "react"
import { useAuth } from "@/contexts/AuthContext"
import { ArrowRightLeft } from "lucide-react"
import { useSearchParams } from "next/navigation"
import { useLocalizedRouter } from "@/hooks/useLocalizedRouter"
import { usePagination } from "@/hooks/usePagination"
import Pagination from "@/components/common/Pagination"
import { useLanguage } from "@/contexts/LanguageContext"
import OfflineWarningBanner from "./OfflineWarningBanner"
import { useWarehouseTransactions, type Transaction } from "@/hooks/useWarehouseTransactions"
import { formatKstTimestamp as formatDate } from "./transactions/types"
import { filterTransactions } from "./transactions/filterTransactions"
import { TransactionsFilterBar } from "./transactions/TransactionsFilterBar"
import { TransactionsTableView } from "./transactions/TransactionsTableView"
import { TransactionDetailModal } from "./transactions/TransactionDetailModal"
import ExcelPasteGridWrapper from "@/components/common/ExcelPasteGridWrapper"
import { useColumnViewPresets, ColumnConfig } from "@/hooks/useColumnViewPresets"
import { ColumnMapping } from "@/lib/grid/clipboardGridParser"
import { useBulkTransactionPaste } from "@/hooks/warehouse/useBulkTransactionPaste"

const TX_DEFAULT_COLUMNS: ColumnConfig[] = [
  { id: "timestamp", label: "일시", width: 160, visible: true },
  { id: "type", label: "구분", width: 90, visible: true },
  { id: "warehouse", label: "창고", width: 140, visible: true },
  { id: "item_name", label: "자재명", width: 220, visible: true },
  { id: "quantity", label: "수량", width: 100, visible: true },
  { id: "target", label: "입/출고처", width: 200, visible: true },
  { id: "user_name", label: "작업자", width: 110, visible: true },
  { id: "memo", label: "메모", width: 180, visible: true },
]

export default function TransactionsContent() {
  const { t } = useLanguage()
  const { appUser, currentViewBranchId } = useAuth()
  const router = useLocalizedRouter()
  const searchParams = useSearchParams()
  const highlightId = searchParams.get("highlight")
  const tParam = searchParams.get("t")

  const { columns, updateWidth } = useColumnViewPresets("warehouse_transactions_table_v1", TX_DEFAULT_COLUMNS)
  const columnWidths = useMemo(() => Object.fromEntries(columns.map(c => [c.id, c.width || 120])), [columns])

  const {
    activeHighlightId, setActiveHighlightId, transactions, lists, loading,
    searchQuery, setSearchQuery, sortDirection, setSortDirection,
    selectedMonth, setSelectedMonth, showTodayOnly, setShowTodayOnly,
    selectedListId, setSelectedListId, filterType, setFilterType,
    selectedDetailTx, setSelectedDetailTx,
  } = useWarehouseTransactions(appUser, currentViewBranchId, highlightId, tParam)

  const getWarehouseName = (tx: Transaction) => {
    const found = lists.find(l => l.list_id === tx.list_id || l.list_id === tx.warehouse_id)
    return found ? found.list_name : (t('미지정 창고') || "미지정 창고")
  }

  const txColumnMappings: ColumnMapping<Transaction>[] = useMemo(() => [
    { key: 'item_name', label: t('자재명'), required: true },
    { key: 'quantity', label: t('수량'), required: true, transform: (val: string | number) => Number.parseFloat(String(val).replace(/,/g, '')) || 0 },
    { key: 'type', label: t('구분') },
    { key: 'target', label: t('입/출고처 (현장명)') },
    { key: 'memo', label: t('메모') },
  ], [t])

  const { handleBulkPaste, isProcessing } = useBulkTransactionPaste({
    company_code: appUser?.company_code,
    selectedListId,
  })

  useEffect(() => {
    if (activeHighlightId && !loading && transactions.length > 0) {
      setTimeout(() => {
        const el = document.getElementById(`tx-${activeHighlightId}`) || document.getElementById(`tx-mobile-${activeHighlightId}`)
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }, 100)
    }
  }, [activeHighlightId, loading, transactions])

  const filteredTransactions = useMemo(() => {
    return filterTransactions(transactions, { selectedListId, showTodayOnly, filterType, searchQuery, sortDirection })
  }, [transactions, selectedListId, showTodayOnly, filterType, searchQuery, sortDirection])

  const { paginatedData, currentPage, totalPages, totalCount, itemsPerPage, setCurrentPage } = usePagination<Transaction>(filteredTransactions, 20)
  const isDataEmpty = !loading && filteredTransactions.length === 0

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <OfflineWarningBanner />
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-black text-neutral-900 dark:text-white flex items-center gap-2.5">
            <ArrowRightLeft className="w-7 h-7 text-blue-600 dark:text-blue-400" />
            {t('입출고 수불 내역')}
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            {t('전체 사업장 및 창고의 입출고 변동 기록을 실시간으로 추적합니다.')}
          </p>
        </div>
      </div>

      <TransactionsFilterBar
        lists={lists} selectedListId={selectedListId} setSelectedListId={setSelectedListId}
        selectedMonth={selectedMonth} setSelectedMonth={setSelectedMonth}
        showTodayOnly={showTodayOnly} setShowTodayOnly={setShowTodayOnly}
        searchQuery={searchQuery} setSearchQuery={setSearchQuery}
        filterType={filterType} setFilterType={setFilterType}
      />

      <ExcelPasteGridWrapper columnMappings={txColumnMappings} onPasteSuccess={handleBulkPaste} disabled={isProcessing}>
        <TransactionsTableView
          loading={loading} isDataEmpty={isDataEmpty} selectedMonth={selectedMonth} paginatedData={paginatedData}
          activeHighlightId={activeHighlightId} sortDirection={sortDirection}
          onToggleSort={() => setSortDirection(prev => prev === "desc" ? "asc" : "desc")}
          columnWidths={columnWidths} onResizeColumn={updateWidth}
          onSelectDetail={setSelectedDetailTx} formatDate={formatDate} getWarehouseName={getWarehouseName}
          onSelectMobileCard={(selected) => {
            if (activeHighlightId === selected.id) {
              setActiveHighlightId(null)
              router.replace('/warehouse/transactions', { scroll: false })
            }
            setSelectedDetailTx(selected)
          }}
        />
      </ExcelPasteGridWrapper>

      <Pagination
        currentPage={currentPage} totalPages={totalPages} totalCount={totalCount}
        itemsPerPage={itemsPerPage} onPageChange={setCurrentPage}
      />

      <TransactionDetailModal
        selectedDetailTx={selectedDetailTx} onClose={() => setSelectedDetailTx(null)}
        formatDate={formatDate} getWarehouseName={getWarehouseName}
      />
    </div>
  )
}
