"use client"

import React, { useEffect } from "react"
import { Search, CreditCard, Package, ArrowUpDown, ChevronLeft, ChevronRight } from "lucide-react"
import { useSubscriptionsAdmin } from "@/hooks/useSubscriptionsAdmin"
import { SubscriptionRow } from "./SubscriptionRow"
import { SubscriptionExtendModal } from "./SubscriptionExtendModal"

export default function SubscriptionsPage() {
  const {
    searchTerm,
    setSearchTerm,
    subscriptions,
    isLoading,
    isProcessing,
    isExtendModalOpen,
    setIsExtendModalOpen,
    expandedUid,
    setExpandedUid,
    sortField,
    setSortField,
    sortDirection,
    setSortDirection,
    currentPage,
    setCurrentPage,
    itemsPerPage,
    handleCancel,
    openExtendModal,
    handleExtend,
  } = useSubscriptionsAdmin()

  const handleSort = (field: string) => {
    if (sortField === field) {
      setSortDirection(sortDirection === "asc" ? "desc" : "asc")
    } else {
      setSortField(field)
      setSortDirection("asc")
    }
  }

  useEffect(() => {
    setCurrentPage(1)
  }, [searchTerm, setCurrentPage])

  const filteredSubs = subscriptions.filter(s => s.company.toLowerCase().includes(searchTerm.toLowerCase()))

  const sortedSubs = [...filteredSubs].sort((a, b) => {
    let valA = a[sortField] || ''
    let valB = b[sortField] || ''
    if (sortField === 'expire_date') {
      valA = valA ? (valA as Date).getTime() : 0
      valB = valB ? (valB as Date).getTime() : 0
    }
    if (valA < valB) return sortDirection === 'asc' ? -1 : 1
    if (valA > valB) return sortDirection === 'asc' ? 1 : -1
    return 0
  })

  const totalPages = Math.max(1, Math.ceil(sortedSubs.length / itemsPerPage))
  const paginatedSubs = sortedSubs.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage)

  return (
    <main className="w-full max-w-[95%] mx-auto p-4 md:p-8 space-y-8 pb-20">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 backdrop-blur-md bg-white/30 dark:bg-black/30 p-6 rounded-2xl border border-white/20 dark:border-white/10 shadow-sm">
        <div>
          <h1 className="text-3xl font-bold tracking-tight bg-gradient-to-br from-neutral-900 to-neutral-500 dark:from-white dark:to-neutral-400 bg-clip-text text-transparent">
            구독 및 결제 관리
          </h1>
          <p className="text-neutral-500 dark:text-neutral-400 mt-1">
            고객사의 구독 상태를 모니터링하고 정기결제 해지 및 기한 연장을 관리하세요.
          </p>
        </div>
      </header>

      <section className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm">
        <div className="p-5 border-b border-neutral-200 dark:border-neutral-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-100 dark:bg-indigo-900/50 rounded-full">
              <CreditCard className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            </div>
            <h2 className="text-lg font-bold text-neutral-900 dark:text-white">전체 구독 회원 상태</h2>
          </div>
          <div className="relative w-full sm:max-w-xs">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              placeholder="고객사 이름 검색..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
            />
          </div>
        </div>

        <div className="overflow-x-auto min-h-[400px]">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center h-64">
              <Package className="w-8 h-8 text-neutral-400 animate-bounce mb-4" />
              <p className="text-neutral-500 text-sm">데이터를 불러오는 중입니다...</p>
            </div>
          ) : (
            <table className="w-full min-w-[650px] text-left text-sm whitespace-nowrap">
              <thead className="bg-neutral-50 dark:bg-neutral-900/80 border-b border-neutral-200 dark:border-neutral-800">
                <tr>
                  <th className="font-semibold py-4 px-6 text-neutral-500 cursor-pointer hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors" onClick={() => handleSort('company')}>
                    <div className="flex items-center gap-1">고객사 <ArrowUpDown className="w-3 h-3 opacity-50" /></div>
                  </th>
                  <th className="font-semibold py-4 px-6 text-neutral-500 cursor-pointer hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors" onClick={() => handleSort('plan')}>
                    <div className="flex items-center gap-1">요금제 <ArrowUpDown className="w-3 h-3 opacity-50" /></div>
                  </th>
                  <th className="font-semibold py-4 px-6 text-neutral-500 cursor-pointer hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors" onClick={() => handleSort('status')}>
                    <div className="flex items-center gap-1">상태 <ArrowUpDown className="w-3 h-3 opacity-50" /></div>
                  </th>
                  <th className="font-semibold py-4 px-6 text-neutral-500 cursor-pointer hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors" onClick={() => handleSort('expire_date')}>
                    <div className="flex items-center gap-1">만료일 (다음 결제일) <ArrowUpDown className="w-3 h-3 opacity-50" /></div>
                  </th>
                  <th className="font-semibold py-4 px-6 text-neutral-500 cursor-pointer hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors" onClick={() => handleSort('last_extended_days')}>
                    <div className="flex items-center gap-1">연장 내역 <ArrowUpDown className="w-3 h-3 opacity-50" /></div>
                  </th>
                  <th className="font-semibold py-4 px-6 text-neutral-500 text-right">관리 (CS)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {paginatedSubs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-neutral-500">조회된 내역이 없습니다.</td>
                  </tr>
                ) : paginatedSubs.map((sub) => (
                  <SubscriptionRow
                    key={sub.uid}
                    sub={sub}
                    isExpanded={expandedUid === sub.uid}
                    isProcessing={isProcessing}
                    onToggleExpand={() => setExpandedUid(expandedUid === sub.uid ? null : sub.uid)}
                    onOpenExtendModal={openExtendModal}
                    onCancel={handleCancel}
                  />
                ))}
              </tbody>
            </table>
          )}
        </div>

        {!isLoading && sortedSubs.length > 0 && (
          <div className="p-4 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
            <div className="text-sm text-neutral-500">
              총 <span className="font-bold text-neutral-900 dark:text-white">{sortedSubs.length}</span>명 중 {(currentPage - 1) * itemsPerPage + 1}-{Math.min(currentPage * itemsPerPage, sortedSubs.length)} 표시
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="p-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-500 hover:bg-neutral-50 dark:hover:bg-neutral-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="flex items-center gap-1">
                {Array.from({ length: totalPages }).map((_, i) => (
                  <button
                    key={i}
                    onClick={() => setCurrentPage(i + 1)}
                    className={`w-8 h-8 rounded-lg text-sm font-medium transition-colors ${
                      currentPage === i + 1 
                        ? 'bg-indigo-600 text-white' 
                        : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    }`}
                  >
                    {i + 1}
                  </button>
                ))}
              </div>
              <button
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="p-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-500 hover:bg-neutral-50 dark:hover:bg-neutral-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </section>

      <SubscriptionExtendModal
        isOpen={isExtendModalOpen}
        isProcessing={isProcessing}
        onClose={() => setIsExtendModalOpen(false)}
        onExtend={handleExtend}
      />
    </main>
  )
}
