"use client"
import React from "react";
import { Suspense } from "react"

import { useEffect, useState } from "react"
import { collection, query, onSnapshot, where } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { useAuth } from "@/contexts/AuthContext"
import { ClipboardList, Search, ArrowRightLeft, ArrowDownToLine, ArrowUpFromLine, Calendar, Package, X, Building } from "lucide-react"
import { useSearchParams, useParams } from "next/navigation"
import { useLocalizedRouter } from "@/hooks/useLocalizedRouter"
import { usePagination } from "@/hooks/usePagination"
import Pagination from "@/components/common/Pagination"
import { useLanguage } from "@/contexts/LanguageContext";
import OfflineWarningBanner from "./OfflineWarningBanner";

interface Transaction {
  id: string
  company_code: string
  list_id: string
  folder_id: string
  item_id: string
  item_name: string
  sku_code: string
  type: "IN" | "OUT" | "ADJUST"
  quantity: number
  target: string
  memo: string
  user_name: string
  created_at: any
  month: string
}

// KST 기준 YYYY-MM 반환
function getKSTMonth(): string {
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 7);
}

export default function TransactionsContent() {
  const { t } = useLanguage();
  const { appUser, currentViewBranchId } = useAuth()
  const searchParams = useSearchParams()
  const router = useLocalizedRouter()
  const params = useParams()
  const lang = params?.lang as string || 'ko'
  const highlightId = searchParams.get("highlight")
  const tParam = searchParams.get("t")
  const [activeHighlightId, setActiveHighlightId] = useState<string | null>(highlightId)

  // --- All hooks declared unconditionally (React rules of hooks) ---
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [lists, setLists] = useState<{list_id: string, list_name: string}[]>([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState("")
  const [sortDirection, setSortDirection] = useState<"desc" | "asc">("desc")
  const [selectedMonth, setSelectedMonth] = useState<string>(getKSTMonth())
  const [showTodayOnly, setShowTodayOnly] = useState(false)
  const [selectedListId, setSelectedListId] = useState("all")
  const [filterType, setFilterType] = useState<"ALL" | "IN" | "OUT" | "PRODUCTION">("ALL")
  const [selectedDetailTx, setSelectedDetailTx] = useState<Transaction | null>(null)

  useEffect(() => {
    setActiveHighlightId(highlightId)
  }, [highlightId, tParam])

  // Fetch Warehouse Lists
  useEffect(() => {
    if (!db || !appUser?.company_code) return
    const company_code = appUser.company_code
    const listsQuery = query(
      collection(db, "Companies", company_code, "Inventory_Lists"),
      where("is_deleted", "==", false)
    )
    const unsubLists = onSnapshot(listsQuery, snap => {
      let fetchedLists = snap.docs.map(doc => {
        const data = doc.data()
        const b = data.branch_id || "공통"
        return { 
          list_id: doc.id, 
          list_name: `[${b}] ${data.list_name || "이름 없음"}`,
          branch_id: b
        }
      });
      
      const isMaster = appUser?.rank === "대표" || appUser?.role === "master";
      const isHQView = !currentViewBranchId || currentViewBranchId === "ALL" || currentViewBranchId === "HQ";
      
      if (!isMaster || !isHQView) {
        const filterBranch = isMaster ? currentViewBranchId : (appUser?.branch || "공통");
        fetchedLists = fetchedLists.filter(list => 
          list.branch_id === "공통" || list.branch_id === filterBranch
        );
      }

      const getPriority = (branchId: string) => {
        if (branchId === '공통' || branchId === '공용') return 1;
        if (branchId === '본사' || branchId === 'HQ') return 2;
        return 3;
      };

      fetchedLists.sort((a, b) => {
        const pA = getPriority(a.branch_id);
        const pB = getPriority(b.branch_id);
        if (pA !== pB) return pA - pB;
        if (pA === 3 && a.branch_id !== b.branch_id) {
          return a.branch_id.localeCompare(b.branch_id);
        }
        const aName = a.list_name.split('] ')[1] || a.list_name;
        const bName = b.list_name.split('] ')[1] || b.list_name;
        return aName.localeCompare(bName);
      });
      setLists(fetchedLists);
    })
    return () => unsubLists()
  }, [appUser?.company_code, appUser?.rank, appUser?.role, appUser?.branch, currentViewBranchId])

  // Helper to get warehouse name safely
  const getWarehouseName = (tx: any) => {
    if (tx.warehouse_name) return tx.warehouse_name;
    const found = lists.find(l => l.list_id === tx.list_id || l.list_id === (tx as any).warehouse_id);
    return found ? found.list_name : (t('미지정 창고') || "미지정 창고");
  };

  // Fetch Transactions — company_code 기준 전체 조회 후 클라이언트에서 월 필터링 (all이면 전체)
  useEffect(() => {
    if (!db || !appUser?.company_code) return
    const company_code = appUser.company_code
    setLoading(true)

    const q = query(collection(db, "Companies", company_code, "Inventory_Transactions"))

    const unsub = onSnapshot(q, (snapshot) => {
      const allData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as any[];

      const filtered = allData.filter(item => {
        if (!selectedMonth || selectedMonth === "all") return true;
        // 1순위: date 문자열 필드 (YYYY-MM-DD)
        if (item.date && typeof item.date === 'string') {
          return item.date.startsWith(selectedMonth);
        }
        // 2순위: month 필드 (YYYY-MM)
        if (item.month) {
          return item.month === selectedMonth;
        }
        // 3순위: created_at Timestamp → KST 변환 후 월 비교
        if (item.created_at?.toDate) {
          const d = item.created_at.toDate();
          const kst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
          return kst.toISOString().slice(0, 7) === selectedMonth;
        }
        return true;
      });

      setTransactions(filtered as Transaction[]);
      setLoading(false);
    }, (error) => {
      console.error("Transactions load error:", error)
      setLoading(false)
    })

    return () => unsub()
  }, [appUser?.company_code, selectedMonth])

  // Scroll to highlighted row
  useEffect(() => {
    if (activeHighlightId && !loading && transactions.length > 0) {
      setTimeout(() => {
        const el = document.getElementById(`tx-${activeHighlightId}`) || document.getElementById(`tx-mobile-${activeHighlightId}`)
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" })
        }
      }, 100)
    }
  }, [activeHighlightId, loading, transactions])

  const filteredData = transactions.filter(tx => {
    if (selectedListId !== "all" && tx.list_id !== selectedListId && (tx as any).warehouse_id !== selectedListId) return false;

    if (showTodayOnly) {
      // KST 기준 오늘 날짜
      const nowKST = new Date(Date.now() + 9 * 60 * 60 * 1000);
      const todayDateStr = nowKST.toISOString().slice(0, 10);
      const txDate = (tx as any).date || (tx.created_at ? new Date(tx.created_at.toDate().getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10) : null);
      if (txDate !== todayDateStr) return false;
    }

    const isProduction = (tx as any).sub_type === '생산출고' || (tx as any).sub_type === '생산입고' || (tx as any).note?.includes('생산');
    if (filterType === 'IN' && (tx.type !== 'IN' || isProduction)) return false;
    if (filterType === 'OUT' && (tx.type !== 'OUT' || isProduction)) return false;
    if (filterType === 'PRODUCTION' && !isProduction) return false;

    const search = searchQuery.toLowerCase();
    return (tx.item_name || "").toLowerCase().includes(search) ||
           (tx.target || "").toLowerCase().includes(search) ||
           (tx.user_name || "").toLowerCase().includes(search) ||
           ((tx as any).warehouse_name || "").toLowerCase().includes(search)
  }).sort((a, b) => {
    const timeA = a.created_at?.toMillis?.() || 0
    const timeB = b.created_at?.toMillis?.() || 0
    return sortDirection === "desc" ? timeB - timeA : timeA - timeB
  })

  const { paginatedData, currentPage, totalPages, totalCount, itemsPerPage, setCurrentPage, resetPage } = usePagination(filteredData, 20)

  React.useEffect(() => {
    resetPage()
  }, [searchQuery, selectedMonth, selectedListId, filterType, sortDirection])

  const formatDate = (timestamp: any) => {
    if (!timestamp) return "-"
    try {
      const d = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
      // KST 표시
      const kst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
      return `${kst.getFullYear()}-${String(kst.getMonth()+1).padStart(2,'0')}-${String(kst.getDate()).padStart(2,'0')} ${String(kst.getHours()).padStart(2,'0')}:${String(kst.getMinutes()).padStart(2,'0')}`
    } catch { return "-" }
  }

  // --- Permission guard rendered after all hooks ---
  const hasCustomPermission = appUser?.role === 'master' || appUser?.role === 'admin' || appUser?.custom_permissions?.canViewTransactions !== false;

  if (!appUser) return null
  if (!hasCustomPermission) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] p-4 text-center">
        <div className="bg-neutral-100 dark:bg-neutral-800 rounded-full p-6 mb-6">
          <ClipboardList className="w-12 h-12 text-neutral-400" />
        </div>
        <h2 className="text-2xl font-bold mb-4">{t('접근 권한이 없습니다')}</h2>
        <p className="text-neutral-500 mb-8 max-w-md">
          {t('이 메뉴에 접근할 수 있는 권한이 없습니다. 관리자에게 문의하세요.')}</p>
        <button
          onClick={() => router.push("/dashboard")}
          className="bg-blue-600 hover:bg-blue-700 text-white font-medium px-6 py-3 rounded-xl transition-colors"
        >
          {t('대시보드로 돌아가기')}</button>
      </div>
    )
  }

  return (
    <main className="w-full h-full overflow-y-auto custom-scrollbar p-4 md:p-8">
      <div className="max-w-[95%] mx-auto space-y-6 min-h-full">
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2 text-neutral-900 dark:text-white">
            <ClipboardList className="w-6 h-6 text-blue-500" />
            {t('입출고 내역')}</h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            {t('월별 및 창고별로 모든 자재의 입고 및 출고 기록을 조회합니다.')}</p>
        </div>
      </header>

      <OfflineWarningBanner />

      {/* Filters Toolbar */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-4 flex flex-col md:flex-row gap-4 items-center justify-between shadow-sm">
        <div className="flex flex-col sm:flex-row items-center gap-4 w-full md:w-auto">
          {/* Month Picker & Today Toggle */}
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Calendar className="w-5 h-5 text-neutral-400 shrink-0" />
            <input
              type="month"
              value={selectedMonth === "all" ? "" : selectedMonth}
              onChange={e => setSelectedMonth(e.target.value || "all")}
              className="px-3 py-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-lg text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500 w-full sm:w-auto"
            />
            {selectedMonth !== "all" ? (
              <button
                type="button"
                onClick={() => setSelectedMonth("all")}
                className="px-2.5 py-2 text-xs font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 hover:bg-blue-100 rounded-lg border border-blue-200 dark:border-blue-800 transition-colors shrink-0"
              >
                {t('전체 기간')}
              </button>
            ) : (
              <span className="px-2.5 py-1.5 text-xs font-bold text-green-600 dark:text-green-400 bg-green-50 dark:bg-green-900/30 rounded-lg border border-green-200 dark:border-green-800 shrink-0">
                {t('전체 기간 조회 중')}
              </span>
            )}
            <label className="flex items-center gap-2 ml-1 cursor-pointer border border-neutral-300 dark:border-neutral-700 px-3 py-2 rounded-lg bg-neutral-50 dark:bg-neutral-950 transition-colors hover:bg-neutral-100 dark:hover:bg-neutral-900 shrink-0">
              <input
                type="checkbox"
                checked={showTodayOnly}
                onChange={e => setShowTodayOnly(e.target.checked)}
                className="w-4 h-4 text-blue-600 rounded border-gray-300"
              />
              <span className="text-sm font-medium text-neutral-700 dark:text-neutral-300 whitespace-nowrap">{t('당일 보기')}</span>
            </label>
          </div>

          {/* Warehouse Dropdown */}
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Package className="w-5 h-5 text-neutral-400" />
            <select
              value={selectedListId}
              onChange={e => setSelectedListId(e.target.value)}
              className="px-3 py-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-lg text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500 w-full appearance-none"
            >
              <option value="all">{t('전체 창고')}</option>
              {lists.map(list => (
                <option key={list.list_id} value={list.list_id}>{list.list_name}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Search Input */}
        <div className="relative w-full md:max-w-xs shrink-0">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            placeholder={t('자재명, 현장명, 작업자 검색...')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50 transition-shadow"
          />
        </div>
      </div>

      {/* Type Filter Tabs */}
      <div className="flex gap-1 bg-neutral-100 dark:bg-neutral-800 p-1 rounded-lg w-fit mb-4">
        {[
          { id: 'ALL', label: '전체 내역' },
          { id: 'IN', label: '입고 내역' },
          { id: 'OUT', label: '출고 내역' },
          { id: 'PRODUCTION', label: '생산 (자동차감)' }
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setFilterType(tab.id as any)}
            className={`px-5 py-2 rounded-md text-sm font-medium transition-all ${filterType === tab.id ? 'bg-white dark:bg-neutral-900 shadow text-blue-600 scale-100' : 'text-neutral-500 hover:text-neutral-700 scale-95'}`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Data Table */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm overflow-hidden flex flex-col">
        {/* PC Table View */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-neutral-50 dark:bg-neutral-900/80 sticky top-0 border-b border-neutral-200 dark:border-neutral-800 z-10">
              <tr>
                <th
                  className="font-semibold py-4 px-6 text-neutral-500 dark:text-neutral-400 cursor-pointer hover:text-neutral-900 dark:hover:text-white transition-colors"
                  onClick={() => setSortDirection(prev => prev === "desc" ? "asc" : "desc")}
                >
                  <div className="flex items-center gap-1">
                    {t('일시')}{sortDirection === "desc" ? "↓" : "↑"}
                  </div>
                </th>
                <th className="font-semibold py-4 px-6 text-neutral-500 dark:text-neutral-400">{t('구분')}</th>
                <th className="font-semibold py-4 px-6 text-neutral-500 dark:text-neutral-400">{t('창고')}</th>
                <th className="font-semibold py-4 px-6 text-neutral-500 dark:text-neutral-400 w-1/4">{t('자재명')}</th>
                <th className="font-semibold py-4 px-6 text-neutral-500 dark:text-neutral-400 text-right">{t('수량')}</th>
                <th className="font-semibold py-4 px-6 text-neutral-500 dark:text-neutral-400 w-1/4">{t('입/출고처 (현장명)')}</th>
                <th className="font-semibold py-4 px-6 text-neutral-500 dark:text-neutral-400">{t('작업자')}</th>
                <th className="font-semibold py-4 px-6 text-neutral-500 dark:text-neutral-400">{t('메모')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {loading ? (
                <tr><td colSpan={8} className="py-12 text-center text-neutral-400">{t('로딩 중...')}</td></tr>
              ) : filteredData.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-16 text-center text-neutral-500 dark:text-neutral-400">
                    <div className="flex flex-col items-center gap-3">
                      <ArrowRightLeft className="w-10 h-10 text-neutral-300 dark:text-neutral-600" />
                      <p className="text-lg font-medium">{selectedMonth === "all" ? t('전체 기간') : selectedMonth} {t('기록이 없습니다.')}</p>
                      <p className="text-sm">{t('조건에 맞는 입출고 내역이 존재하지 않습니다.')}</p>
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedData.map(tx => (
                  <tr
                      key={tx.id}
                      id={`tx-${tx.id}`}
                      onClick={() => {
                        if (activeHighlightId === tx.id) {
                          setActiveHighlightId(null)
                          router.replace('/warehouse/transactions', { scroll: false });
                        }
                        setSelectedDetailTx(tx)
                      }}
                      className={`transition-colors cursor-pointer ${
                        activeHighlightId === tx.id
                          ? "bg-yellow-100 dark:bg-yellow-900/40 animate-pulse border-y-2 border-yellow-400"
                          : "hover:bg-neutral-50 dark:hover:bg-neutral-800/50"
                      }`}
                    >
                    <td className="py-4 px-6 text-neutral-500 dark:text-neutral-400">{formatDate(tx.created_at)}</td>
                    <td className="py-4 px-6">
                      {tx.type === "IN" ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-400 text-xs font-bold border border-green-200 dark:border-green-800">
                          <ArrowDownToLine className="w-3.5 h-3.5" />
                          {t('입고')}</span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-400 text-xs font-bold border border-red-200 dark:border-red-800">
                          <ArrowUpFromLine className="w-3.5 h-3.5" />
                          {t('출고')}</span>
                      )}
                    </td>
                    <td className="py-4 px-6 font-semibold text-neutral-800 dark:text-neutral-200">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 text-xs border border-blue-200 dark:border-blue-800">
                        <Building className="w-3.5 h-3.5" />
                        {getWarehouseName(tx)}
                      </span>
                    </td>
                    <td className="py-4 px-6 font-semibold text-neutral-900 dark:text-neutral-100">
                      {tx.item_name}
                      <div className="text-xs font-normal text-neutral-400 mt-0.5">{tx.sku_code}</div>
                    </td>
                    <td className={`py-4 px-6 text-right font-bold text-lg ${tx.type === 'IN' ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                      {tx.type === 'IN' ? '+' : '-'}{tx.quantity}
                    </td>
                    <td className="py-4 px-6 font-medium text-neutral-800 dark:text-neutral-200">{tx.target}</td>
                    <td className="py-4 px-6 text-neutral-600 dark:text-neutral-400">{tx.user_name}</td>
                    <td className="py-4 px-6 text-neutral-500 dark:text-neutral-400 text-xs">{tx.memo || "-"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Card View */}
        <div className="block md:hidden p-4 space-y-3 bg-neutral-50/50 dark:bg-neutral-950/50 min-h-[400px]">
          {loading ? (
            <div className="py-12 text-center text-neutral-400">{t('로딩 중...')}</div>
          ) : filteredData.length === 0 ? (
            <div className="py-16 text-center text-neutral-500 dark:text-neutral-400 flex flex-col items-center gap-3">
              <ArrowRightLeft className="w-10 h-10 text-neutral-300 dark:text-neutral-600" />
              <p className="text-lg font-medium">{selectedMonth === "all" ? t('전체 기간') : selectedMonth} {t('기록이 없습니다.')}</p>
              <p className="text-sm">{t('조건에 맞는 입출고 내역이 존재하지 않습니다.')}</p>
            </div>
          ) : (
            paginatedData.map(tx => (
                <div
                  key={tx.id}
                  id={`tx-mobile-${tx.id}`}
                  onClick={() => {
                    if (activeHighlightId === tx.id) {
                      setActiveHighlightId(null)
                      router.replace('/warehouse/transactions', { scroll: false });
                    }
                    setSelectedDetailTx(tx)
                  }}
                  className={`p-4 rounded-xl border cursor-pointer transition-colors ${
                    activeHighlightId === tx.id
                      ? "bg-yellow-100 border-yellow-400 dark:bg-yellow-900/30"
                      : "bg-white border-neutral-200 dark:bg-neutral-900 dark:border-neutral-800"
                  }`}
                >
                <div className="flex justify-between items-start mb-1">
                  <div className="flex flex-col">
                    <span className="text-xs text-neutral-400 font-mono mb-1">{formatDate(tx.created_at)}</span>
                    <h3 className="font-bold text-neutral-900 dark:text-white text-base leading-tight">{tx.item_name}</h3>
                    <span className="text-[10px] text-neutral-500 font-mono mt-0.5">{tx.sku_code || "바코드 없음"}</span>
                  </div>
                  <div className="flex flex-col items-end gap-2 shrink-0">
                    {tx.type === "IN" ? (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-400 text-[10px] font-bold border border-green-200 dark:border-green-800">
                        <ArrowDownToLine className="w-3 h-3" />
                        {t('입고')}</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-400 text-[10px] font-bold border border-red-200 dark:border-red-800">
                        <ArrowUpFromLine className="w-3 h-3" />
                        {t('출고')}</span>
                    )}
                    <span className={`font-black text-lg ${tx.type === 'IN' ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                      {tx.type === 'IN' ? '+' : '-'}{tx.quantity}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-sm bg-neutral-50 dark:bg-neutral-950/50 p-2.5 rounded-lg border border-neutral-100 dark:border-neutral-800">
                  <div className="flex flex-col">
                    <span className="text-[10px] font-bold text-neutral-400 mb-0.5">{t('소속 창고')}</span>
                    <span className="font-medium text-neutral-700 dark:text-neutral-300 truncate">{getWarehouseName(tx)}</span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[10px] font-bold text-neutral-400 mb-0.5">{tx.type === 'IN' ? '입고처' : '출고처'}</span>
                    <span className="font-medium text-neutral-700 dark:text-neutral-300 truncate">{tx.target || "-"}</span>
                  </div>
                  <div className="flex flex-col col-span-2">
                    <span className="text-[10px] font-bold text-neutral-400 mb-0.5">{t('작업자')}</span>
                    <span className="font-medium text-neutral-700 dark:text-neutral-300 truncate">{tx.user_name || "-"}</span>
                  </div>
                  {tx.memo && (
                    <div className="col-span-2 flex flex-col mt-1 pt-1 border-t border-neutral-200 dark:border-neutral-800">
                      <span className="text-[10px] font-bold text-neutral-400 mb-0.5">{t('메모')}</span>
                      <span className="text-xs text-neutral-600 dark:text-neutral-400 break-words">{tx.memo}</span>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
        </div>
      </div>
      <Pagination
        currentPage={currentPage}
        totalPages={totalPages}
        totalCount={totalCount}
        itemsPerPage={itemsPerPage}
        onPageChange={setCurrentPage}
      />

      {/* 입출고 세부 내역 상세 모달 (Transaction Detail Modal) */}
      {selectedDetailTx && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in duration-200">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between bg-neutral-50/50 dark:bg-neutral-950/50">
              <div className="flex items-center gap-2">
                <ClipboardList className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                <h3 className="font-bold text-lg text-neutral-900 dark:text-white">
                  {t('입출고 세부 상세 내역')}
                </h3>
              </div>
              <button
                onClick={() => setSelectedDetailTx(null)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-4 text-sm">
              {/* Type and Item Name Header */}
              <div className="flex items-start justify-between pb-4 border-b border-neutral-100 dark:border-neutral-800">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    {selectedDetailTx.type === "IN" ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-400 text-xs font-bold border border-green-200 dark:border-green-800">
                        <ArrowDownToLine className="w-3.5 h-3.5" />
                        {t('입고')}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-400 text-xs font-bold border border-red-200 dark:border-red-800">
                        <ArrowUpFromLine className="w-3.5 h-3.5" />
                        {t('출고')}
                      </span>
                    )}
                    <span className="text-xs text-neutral-400">{formatDate(selectedDetailTx.created_at)}</span>
                  </div>
                  <h2 className="text-xl font-bold text-neutral-900 dark:text-white">{selectedDetailTx.item_name}</h2>
                  <p className="text-xs text-neutral-500 font-mono mt-0.5">{selectedDetailTx.sku_code || "바코드 없음"}</p>
                </div>
                <div className="text-right">
                  <span className="text-xs text-neutral-400 block mb-1">{t('입출고 수량')}</span>
                  <span className={`text-2xl font-black ${selectedDetailTx.type === 'IN' ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                    {selectedDetailTx.type === 'IN' ? '+' : '-'}{selectedDetailTx.quantity}
                  </span>
                </div>
              </div>

              {/* Grid Details */}
              <div className="grid grid-cols-2 gap-4 bg-neutral-50 dark:bg-neutral-950 p-4 rounded-xl border border-neutral-200/60 dark:border-neutral-800">
                <div>
                  <span className="text-xs font-bold text-neutral-400 block mb-1">{t('소속 창고')}</span>
                  {selectedDetailTx.list_id ? (
                    <button
                      type="button"
                      onClick={() => {
                        const targetListId = selectedDetailTx.list_id;
                        const targetItemId = selectedDetailTx.item_id;
                        setSelectedDetailTx(null);
                        router.push(`/warehouse/lists/${targetListId}?item=${targetItemId}`);
                      }}
                      className="inline-flex items-center gap-1 font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      <Building className="w-3.5 h-3.5" />
                      {getWarehouseName(selectedDetailTx)}
                    </button>
                  ) : (
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">{getWarehouseName(selectedDetailTx)}</span>
                  )}
                </div>

                <div>
                  <span className="text-xs font-bold text-neutral-400 block mb-1">{selectedDetailTx.type === 'IN' ? t('입고처 (출처)') : t('출고처 (현장명)')}</span>
                  <span className="font-semibold text-neutral-800 dark:text-neutral-200">{selectedDetailTx.target || "-"}</span>
                </div>

                <div>
                  <span className="text-xs font-bold text-neutral-400 block mb-1">{t('작업 담당자')}</span>
                  <span className="font-semibold text-neutral-800 dark:text-neutral-200">{selectedDetailTx.user_name || "-"}</span>
                </div>

                <div>
                  <span className="text-xs font-bold text-neutral-400 block mb-1">{t('작업 일시 (KST)')}</span>
                  <span className="font-semibold text-neutral-800 dark:text-neutral-200">{formatDate(selectedDetailTx.created_at)}</span>
                </div>
              </div>

              {/* Memo */}
              <div className="bg-neutral-50 dark:bg-neutral-950 p-4 rounded-xl border border-neutral-200/60 dark:border-neutral-800">
                <span className="text-xs font-bold text-neutral-400 block mb-1">{t('작업 메모')}</span>
                <p className="text-neutral-700 dark:text-neutral-300 leading-relaxed whitespace-pre-wrap">{selectedDetailTx.memo || t('등록된 메모가 없습니다.')}</p>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 bg-neutral-50/50 dark:bg-neutral-950/50 border-t border-neutral-200 dark:border-neutral-800 flex justify-end">
              <button
                onClick={() => setSelectedDetailTx(null)}
                className="px-5 py-2 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 rounded-xl text-sm font-bold hover:bg-neutral-800 dark:hover:bg-white transition-colors"
              >
                {t('확인')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Spacer for bottom scroll padding */}
      <div className="h-[200px] shrink-0 w-full" />
    </main>
  )
}
