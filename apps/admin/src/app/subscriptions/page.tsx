"use client"

import React, { useEffect } from "react"
import { Search, CreditCard, Ban, CalendarPlus, ShieldAlert, Package, ChevronDown, ChevronUp, History, ArrowUpDown, ChevronLeft, ChevronRight } from "lucide-react"
import { useSubscriptionsAdmin, usePaymentHistory } from "@/hooks/useSubscriptionsAdmin"
import { formatKstDate, formatKstDateTime } from "@/lib/kst"

export default function SubscriptionsPage() {
  const {
    searchTerm,
    setSearchTerm,
    subscriptions,
    isLoading,
    isProcessing,
    isExtendModalOpen,
    setIsExtendModalOpen,
    selectedUid,
    setSelectedUid,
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

  // Reset to page 1 when searching
  useEffect(() => {
    setCurrentPage(1)
  }, [searchTerm])

  const filteredSubs = subscriptions.filter(s => s.company.toLowerCase().includes(searchTerm.toLowerCase()));

  const sortedSubs = [...filteredSubs].sort((a, b) => {
    let valA = a[sortField] || '';
    let valB = b[sortField] || '';
    
    if (sortField === 'expire_date') {
      valA = valA ? (valA as Date).getTime() : 0;
      valB = valB ? (valB as Date).getTime() : 0;
    }
    
    if (valA < valB) return sortDirection === 'asc' ? -1 : 1;
    if (valA > valB) return sortDirection === 'asc' ? 1 : -1;
    return 0;
  });

  const totalPages = Math.max(1, Math.ceil(sortedSubs.length / itemsPerPage));
  const paginatedSubs = sortedSubs.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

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
            <div>
              <h2 className="text-lg font-bold text-neutral-900 dark:text-white">전체 구독 회원 상태</h2>
            </div>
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
                ) : paginatedSubs.map((sub) => {
                  const isExpanded = expandedUid === sub.uid;
                  return (
                    <React.Fragment key={sub.uid}>
                      <tr 
                        className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors cursor-pointer"
                        onClick={() => setExpandedUid(isExpanded ? null : sub.uid)}
                      >
                        <td className="py-4 px-6 font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                          {isExpanded ? <ChevronUp className="w-4 h-4 text-neutral-400" /> : <ChevronDown className="w-4 h-4 text-neutral-400" />}
                          {sub.company}
                        </td>
                    <td className="py-4 px-6 text-neutral-600 dark:text-neutral-300">{sub.plan}</td>
                    <td className="py-4 px-6">
                      <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                        sub.status === 'ACTIVE' 
                          ? 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400' 
                          : sub.status === 'PENDING_CANCEL'
                          ? 'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-400'
                          : sub.status === 'EXPIRED'
                          ? 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-400'
                          : 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400'
                      }`}>
                        {sub.status === 'PENDING_CANCEL' ? '해지 대기' : sub.status}
                      </span>
                    </td>
                    <td className="py-4 px-6 text-neutral-500">
                      {formatKstDate(sub.expire_date, 'dots') || '-'}
                    </td>
                    <td className="py-4 px-6 text-neutral-500">
                      {sub.last_extended_days ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 text-xs font-semibold">
                          +{sub.last_extended_days}일
                        </span>
                      ) : '-'}
                    </td>
                    <td className="py-4 px-6 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {(sub.status === 'PENDING_CANCEL' || sub.status === 'EXPIRED') && (
                          <button 
                            onClick={() => openExtendModal(sub.uid)}
                            disabled={isProcessing}
                            className="flex items-center gap-1 px-3 py-1.5 bg-blue-100 hover:bg-blue-200 text-blue-700 dark:bg-blue-900/30 dark:hover:bg-blue-900/50 dark:text-blue-400 rounded-lg text-xs font-bold transition-colors disabled:opacity-50"
                          >
                            <CalendarPlus className="w-3.5 h-3.5" />
                            기한 연장
                          </button>
                        )}
                        {sub.status === 'ACTIVE' && (
                          <button 
                            onClick={() => handleCancel(sub.uid, sub.company)}
                            disabled={isProcessing}
                            className="flex items-center gap-1 px-3 py-1.5 bg-red-100 hover:bg-red-200 text-red-700 dark:bg-red-900/30 dark:hover:bg-red-900/50 dark:text-red-400 rounded-lg text-xs font-bold transition-colors disabled:opacity-50"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            해지 예약
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  {isExpanded && (
                    <tr>
                      <td colSpan={6} className="bg-neutral-50/50 dark:bg-neutral-900/30 p-0 border-b border-neutral-200 dark:border-neutral-800">
                        <PaymentHistory uid={sub.uid} />
                      </td>
                    </tr>
                  )}
                  </React.Fragment>
                )})}
              </tbody>
            </table>
          )}
        </div>
        
        {/* Pagination */}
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

      {/* 기한 연장 모달 */}
      {isExtendModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl w-full max-w-sm p-6 shadow-xl border border-neutral-200 dark:border-neutral-800 animate-in fade-in zoom-in-95 duration-200">
            <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-2">이용 기한 연장</h3>
            <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">해당 고객에게 추가 서비스 일수를 부여합니다. 만료일이 자동으로 연장됩니다.</p>
            
            <div className="grid grid-cols-3 gap-3 mb-6">
              <button onClick={() => handleExtend(7)} disabled={isProcessing} className="py-3 border border-blue-200 dark:border-blue-900 bg-blue-50 hover:bg-blue-100 dark:bg-blue-900/20 dark:hover:bg-blue-900/40 text-blue-700 dark:text-blue-400 rounded-xl font-bold transition-colors disabled:opacity-50">
                +7일
              </button>
              <button onClick={() => handleExtend(15)} disabled={isProcessing} className="py-3 border border-indigo-200 dark:border-indigo-900 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/20 dark:hover:bg-indigo-900/40 text-indigo-700 dark:text-indigo-400 rounded-xl font-bold transition-colors disabled:opacity-50">
                +15일
              </button>
              <button onClick={() => handleExtend(30)} disabled={isProcessing} className="py-3 border border-purple-200 dark:border-purple-900 bg-purple-50 hover:bg-purple-100 dark:bg-purple-900/20 dark:hover:bg-purple-900/40 text-purple-700 dark:text-purple-400 rounded-xl font-bold transition-colors disabled:opacity-50">
                +30일
              </button>
            </div>
            
            <button 
              onClick={() => setIsExtendModalOpen(false)}
              disabled={isProcessing}
              className="w-full py-2.5 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-medium rounded-xl transition-colors disabled:opacity-50"
            >
              취소
            </button>
          </div>
        </div>
      )}
    </main>
  )
}

function PaymentHistory({ uid }: { uid: string }) {
  const { payments, loading } = usePaymentHistory(uid);

  if (loading) return <div className="p-6 text-sm text-neutral-500 text-center animate-pulse">결제 내역을 불러오는 중...</div>;

  return (
    <div className="p-4 sm:p-6 bg-white dark:bg-neutral-900 m-2 rounded-xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
      <h4 className="text-sm font-bold mb-4 flex items-center gap-2 text-neutral-700 dark:text-neutral-300">
        <History className="w-4 h-4 text-indigo-500" /> 상세 결제 내역
      </h4>
      {payments.length === 0 ? (
        <div className="text-sm text-neutral-500 bg-neutral-50 dark:bg-neutral-800/50 p-4 rounded-lg text-center">결제 내역이 없습니다. (무료 체험판 또는 결제 이력 없음)</div>
      ) : (
        <div className="space-y-3 max-h-[260px] overflow-y-auto pr-2">
          {payments.map(p => (
            <div key={p.id} className="flex justify-between items-center text-sm p-4 bg-neutral-50 dark:bg-neutral-800/50 rounded-lg border border-neutral-100 dark:border-neutral-800">
              <div className="flex flex-col gap-1">
                <div className="font-extrabold text-neutral-900 dark:text-white text-base">
                  {p.amount ? p.amount.toLocaleString() : 0}원
                </div>
                <div className="text-xs text-neutral-500">
                  결제일시: {formatKstDateTime(p.created_at, 'locale') || '-'}
                  {p.paymentId && <span className="ml-2 text-neutral-400">결제번호: {p.paymentId}</span>}
                </div>
              </div>
              <div>
                <span className={`px-2.5 py-1 text-xs font-bold rounded-md ${
                  p.status === 'success' 
                    ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' 
                    : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'
                }`}>
                  {p.status === 'success' ? '결제 완료' : p.status}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
