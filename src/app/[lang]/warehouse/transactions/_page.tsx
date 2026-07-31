"use client"
import { Suspense } from "react"

import { useEffect, useState } from "react"
import { collection, query, onSnapshot, where, getDocs } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { useAuth } from "@/contexts/AuthContext"
import { ClipboardList, Search, ArrowRightLeft, ArrowDownToLine, ArrowUpFromLine, Calendar, Package, TrendingUp } from "lucide-react"
import { useSearchParams, useRouter } from "next/navigation"
import { useLanguage } from "@/contexts/LanguageContext";
import { useInventoryValuation } from "@/hooks/useInventoryValuation";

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

function TransactionsContent() {
    const { t } = useLanguage();
  const { appUser, currentViewBranchId } = useAuth()
  const searchParams = useSearchParams()
  const router = useRouter()
  const highlightId = searchParams.get("highlight")
  const tParam = searchParams.get("t")
  const [activeHighlightId, setActiveHighlightId] = useState<string | null>(highlightId)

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
  
  useEffect(() => {
    setActiveHighlightId(highlightId)
  }, [highlightId, tParam])

  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [lists, setLists] = useState<{list_id: string, list_name: string}[]>([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState("")
  const [sortDirection, setSortDirection] = useState<"desc" | "asc">("desc")
  
  // Filters
  const [selectedMonth, setSelectedMonth] = useState(new Date().toISOString().slice(0, 7)) // YYYY-MM
  const [showTodayOnly, setShowTodayOnly] = useState(false)
  const [selectedListId, setSelectedListId] = useState("all")
  const [filterType, setFilterType] = useState<"ALL" | "IN" | "OUT" | "PRODUCTION">("ALL")

  // Use the new hook for inventory valuation & growth rate (Options 1 & 3)
  const isExecutive = appUser?.rank === '대표' || appUser?.rank === '이사' || appUser?.role === 'master' || appUser?.role === 'admin';
  const { data: valuationData, isLoading: valuationLoading } = useInventoryValuation({
    companyCode: appUser?.company_code,
    branchName: "전체", // 메인 창고 대시보드에서는 전체 자산 가치를 보여줌
    isExecutive: true // 창고 담당자도 볼 수 있도록 true로 강제 (단, 사내 정책에 따라 조정 가능)
  });

  // Fetch Lists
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

  // Fetch Transactions
  useEffect(() => {
    if (!db || !appUser?.company_code || !selectedMonth) return
    const company_code = appUser.company_code
    setLoading(true)

    const q = query(
      collection(db, "Companies", company_code, "Transactions"),
      where("date", ">=", `${selectedMonth}-01`),
      where("date", "<=", `${selectedMonth}-31`)
    )
    
    // 호환성을 위해 구버전 Inventory_Transactions 도 같이 가져옴
    const oldQ = query(
      collection(db, "Companies", company_code, "Inventory_Transactions"),
      where("month", "==", selectedMonth)
    )

    const unsubscribeNew = onSnapshot(q, (snapshot) => {
      const newData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as any[];
      
      getDocs(oldQ).then(oldSnap => {
         const oldData = oldSnap.docs.map(doc => ({ id: doc.id, ...doc.data() })) as any[];
         const combined = [...newData, ...oldData];
         
         // 중복 제거 (id 기준)
         const unique = Array.from(new Map(combined.map(item => [item.id, item])).values());
         setTransactions(unique as Transaction[]);
         setLoading(false);
      });
    }, (error) => {
      console.error("Transactions load error:", error)
      setLoading(false)
    })

    return () => unsubscribeNew()
  }, [appUser?.company_code, selectedMonth])

  // Scroll to highlight
  useEffect(() => {
    if (activeHighlightId && !loading && transactions.length > 0) {
      setTimeout(() => {
        const el = document.getElementById(`tx-${activeHighlightId}`) || document.getElementById(`tx-mobile-${activeHighlightId}`)
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" })
        }
      }, 100) // brief delay to ensure DOM is ready
    }
  }, [activeHighlightId, loading, transactions])

  const filteredData = transactions.filter(tx => {
    if (selectedListId !== "all" && tx.list_id !== selectedListId && (tx as any).warehouse_id !== selectedListId) return false;
    
    if (showTodayOnly) {
      const todayDateStr = new Date().toISOString().split("T")[0];
      const txDate = (tx as any).date || (tx.created_at ? tx.created_at.toDate().toISOString().split("T")[0] : null);
      if (txDate !== todayDateStr) return false;
    }
    
    // Type Filter
    const isProduction = (tx as any).sub_type === '생산출고' || (tx as any).sub_type === '생산입고' || (tx as any).note?.includes('생산');
    if (filterType === 'IN' && (tx.type !== 'IN' || isProduction)) return false;
    if (filterType === 'OUT' && (tx.type !== 'OUT' || isProduction)) return false;
    if (filterType === 'PRODUCTION' && !isProduction) return false;

    const search = searchQuery.toLowerCase();
    return tx.item_name.toLowerCase().includes(search) || 
           (tx.target || "").toLowerCase().includes(search) ||
           (tx.user_name || "").toLowerCase().includes(search) ||
           ((tx as any).warehouse_name || "").toLowerCase().includes(search)
  }).sort((a, b) => {
    const timeA = a.created_at?.toMillis?.() || 0
    const timeB = b.created_at?.toMillis?.() || 0
    return sortDirection === "desc" ? timeB - timeA : timeA - timeB
  })

  const formatDate = (timestamp: any) => {
    if (!timestamp) return "-"
    const d = timestamp.toDate()
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`
  }

  return (
    <main className="w-full max-w-[95%] mx-auto p-4 md:p-8 space-y-6 pb-20">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2 text-neutral-900 dark:text-white">
            <ClipboardList className="w-6 h-6 text-blue-500" />
            {t('입출고 내역')}</h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            {t('월별 및 창고별로 모든 자재의 입고 및 출고 기록을 조회합니다.')}</p>
        </div>
      </header>

      {/* Top KPI Section (Option 1) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white/70 dark:bg-neutral-900/70 backdrop-blur-xl border border-white/60 dark:border-neutral-800 shadow-[0_10px_30px_-10px_rgba(0,0,0,0.05)] p-5 rounded-[20px] flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-bold text-neutral-500 dark:text-neutral-400">실시간 현재 재고 총 자산 가치</span>
            {!valuationLoading && valuationData?.inventoryGrowthRate !== null && (
              <div className={`flex items-center gap-1 font-bold text-sm ${valuationData!.inventoryGrowthRate >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                {valuationData!.inventoryGrowthRate >= 0 ? <TrendingUp className="w-4 h-4" /> : <TrendingUp className="w-4 h-4 rotate-180" />}
                {valuationData!.inventoryGrowthRate >= 0 ? '+' : ''}{valuationData!.inventoryGrowthRate.toFixed(1)}%
              </div>
            )}
          </div>
          <div className="text-3xl font-black text-neutral-900 dark:text-white">
            {valuationLoading ? "계산 중..." : (
              <>
                {(valuationData?.totalAssetValue || 0).toLocaleString()} <span className="text-lg font-bold text-neutral-400">원</span>
              </>
            )}
          </div>
        </div>

        <div className="bg-white/70 dark:bg-neutral-900/70 backdrop-blur-xl border border-white/60 dark:border-neutral-800 shadow-[0_10px_30px_-10px_rgba(0,0,0,0.05)] p-5 rounded-[20px] flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-bold text-neutral-500 dark:text-neutral-400">전월 마감 확정 스냅샷 가치</span>
            <span className="text-xs text-neutral-400 font-medium px-2 py-1 bg-neutral-100 dark:bg-neutral-800 rounded-md">Fixed</span>
          </div>
          <div className="text-3xl font-black text-neutral-900 dark:text-white">
            {valuationLoading ? "계산 중..." : (
              valuationData?.lastMonthValuation ? (
                <>
                  {valuationData.lastMonthValuation.toLocaleString()} <span className="text-lg font-bold text-neutral-400">원</span>
                </>
              ) : (
                <span className="text-xl text-neutral-400">전월 마감 데이터 수집 중</span>
              )
            )}
          </div>
        </div>
      </div>

      {/* Transaction Impact Summary (Option 3) */}
      {!valuationLoading && valuationData?.lastMonthValuation ? (
        <div className="bg-blue-50 dark:bg-blue-900/20 text-blue-800 dark:text-blue-300 px-4 py-3 rounded-xl text-sm font-medium border border-blue-100 dark:border-blue-800 flex items-center gap-2">
          <Package className="w-4 h-4" />
          이번 달 누적 입출고로 인한 가치 변동 추정: 
          <span className={`font-bold ml-1 ${(valuationData.totalAssetValue - valuationData.lastMonthValuation) >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
            {((valuationData.totalAssetValue - valuationData.lastMonthValuation) > 0 ? "+" : "")}
            {(valuationData.totalAssetValue - valuationData.lastMonthValuation).toLocaleString()} 원
          </span>
        </div>
      ) : null}

      {/* Filters Toolbar */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-4 flex flex-col md:flex-row gap-4 items-center justify-between shadow-sm">
        <div className="flex flex-col sm:flex-row items-center gap-4 w-full md:w-auto">
          {/* Month Picker & Today Toggle */}
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Calendar className="w-5 h-5 text-neutral-400 shrink-0" />
            <input 
              type="month" 
              value={selectedMonth}
              onChange={e => setSelectedMonth(e.target.value)}
              className="px-3 py-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-lg text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500 w-full sm:w-auto"
            />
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
                <th className="font-semibold py-4 px-6 text-neutral-500 dark:text-neutral-400 w-1/4">{t('자재명')}</th>
                <th className="font-semibold py-4 px-6 text-neutral-500 dark:text-neutral-400 text-right">{t('수량')}</th>
                <th className="font-semibold py-4 px-6 text-neutral-500 dark:text-neutral-400 w-1/4">{t('입/출고처 (현장명)')}</th>
                <th className="font-semibold py-4 px-6 text-neutral-500 dark:text-neutral-400">{t('작업자')}</th>
                <th className="font-semibold py-4 px-6 text-neutral-500 dark:text-neutral-400">{t('메모')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {loading ? (
                <tr><td colSpan={7} className="py-12 text-center text-neutral-400">{t('로딩 중...')}</td></tr>
              ) : filteredData.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-16 text-center text-neutral-500 dark:text-neutral-400">
                    <div className="flex flex-col items-center gap-3">
                      <ArrowRightLeft className="w-10 h-10 text-neutral-300 dark:text-neutral-600" />
                      <p className="text-lg font-medium">{selectedMonth} {t('기록이 없습니다.')}</p>
                      <p className="text-sm">{t('조건에 맞는 입출고 내역이 존재하지 않습니다.')}</p>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredData.map(tx => (
                  <tr 
                      key={tx.id} 
                      id={`tx-${tx.id}`}
                      onClick={() => {
                        if (activeHighlightId === tx.id) {
                          setActiveHighlightId(null)
                          router.replace('/transactions', { scroll: false });
                        }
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
              <p className="text-lg font-medium">{selectedMonth} {t('기록이 없습니다.')}</p>
              <p className="text-sm">{t('조건에 맞는 입출고 내역이 존재하지 않습니다.')}</p>
            </div>
          ) : (
            filteredData.map(tx => (
                <div 
                  key={tx.id} 
                  id={`tx-mobile-${tx.id}`}
                  onClick={() => {
                    if (activeHighlightId === tx.id) {
                      setActiveHighlightId(null)
                      router.replace('/transactions', { scroll: false });
                    }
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
                    <span className="text-[10px] font-bold text-neutral-400 mb-0.5">{tx.type === 'IN' ? '입고처' : '출고처'}</span>
                    <span className="font-medium text-neutral-700 dark:text-neutral-300 truncate">{tx.target || "-"}</span>
                  </div>
                  <div className="flex flex-col">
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
    </main>
  )
}

export default function TransactionsPage() {
    const { t } = useLanguage();
  return (
    <Suspense fallback={<div className="p-8 text-center text-neutral-500">{t('로딩 중...')}</div>}>
      <TransactionsContent />
    </Suspense>
  )
}
