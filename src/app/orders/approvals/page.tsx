"use client"

import { useState, useEffect } from "react"
import { useAuth, RankWeight } from "@/contexts/AuthContext"
import { db } from "@/lib/firebase"
import { collection, query, where, onSnapshot, doc, updateDoc, serverTimestamp, orderBy } from "firebase/firestore"
import { toast } from "sonner"
import { FileCheck, CheckCircle2, XCircle, Clock, Search } from "lucide-react"
import { getPlanLimits } from "@/lib/planLimits"
import Link from "next/link"

interface Order {
  id: string
  list_id: string
  item_id: string
  item_name: string
  sku_code: string
  unit: string
  quantity: number
  target_client: string
  requester_uid: string
  requester_name: string
  requester_rank: string
  status: "PENDING" | "APPROVED" | "REJECTED"
  approved_by?: string
  created_at: any
  updated_at?: any
  month?: string
  date?: string
}

export default function OrdersPage() {
  const { appUser } = useAuth()
  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<"ALL" | "PENDING" | "APPROVED" | "REJECTED">("ALL")
  const [searchTerm, setSearchTerm] = useState("")

  const planLimits = getPlanLimits(appUser?.planType)
  const hasCustomPermission = appUser?.role === 'master' || appUser?.role === 'admin' || appUser?.custom_permissions?.canViewOrders !== false;

  if (!appUser) return null
  if (!planLimits.canUseOrders || !hasCustomPermission) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] p-4 text-center">
        <div className="bg-neutral-100 dark:bg-neutral-800 rounded-full p-6 mb-6">
          <FileCheck className="w-12 h-12 text-neutral-400" />
        </div>
        <h2 className="text-2xl font-bold mb-4">{!hasCustomPermission ? "접근 권한이 없습니다" : "프로 플랜 기능입니다"}</h2>
        <p className="text-neutral-500 mb-8 max-w-md">
          {!hasCustomPermission 
            ? "이 메뉴에 접근할 수 있는 권한이 없습니다. 관리자에게 문의하세요." 
            : "발주/주문 시스템은 프로 플랜 이상에서 사용할 수 있습니다. 더 많은 기능을 이용하시려면 요금제를 업그레이드 해주세요."}
        </p>
        {!hasCustomPermission ? (
          <Link 
            href="/dashboard"
            className="bg-blue-600 hover:bg-blue-700 text-white font-medium px-6 py-3 rounded-xl transition-colors"
          >
            대시보드로 돌아가기
          </Link>
        ) : (
          <Link 
            href="/billing"
            className="bg-blue-600 hover:bg-blue-700 text-white font-medium px-6 py-3 rounded-xl transition-colors"
          >
            요금제 업그레이드
          </Link>
        )}
      </div>
    )
  }

  const now = new Date()
  const offset = now.getTimezoneOffset() * 60000
  const localDate = new Date(now.getTime() - offset)
  const todayStr = localDate.toISOString().slice(0, 10)
  const currentMonthStr = todayStr.slice(0, 7)
  const [selectedMonth, setSelectedMonth] = useState(currentMonthStr)
  const [selectedDate, setSelectedDate] = useState(todayStr)
  const [viewWholeMonth, setViewWholeMonth] = useState(false)

  useEffect(() => {
    if (!appUser?.company_code) return
    const companyCode = appUser.company_code
    setLoading(true)

    const q = query(
      collection(db, "Companies", companyCode, "Orders")
    )

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Order[]
      
      data.sort((a, b) => {
        const timeA = a.created_at?.toMillis ? a.created_at.toMillis() : 0
        const timeB = b.created_at?.toMillis ? b.created_at.toMillis() : 0
        return timeB - timeA
      })
      
      setOrders(data)
      setLoading(false)
    })

    return () => unsubscribe()
  }, [appUser?.company_code, selectedMonth])

  const myRankWeight = appUser?.rank ? RankWeight[appUser.rank] : 1
  const canApprove = myRankWeight >= RankWeight["부장"] || appUser?.role === "master"

  const handleAction = async (orderId: string, action: "APPROVED" | "REJECTED") => {
    if (!canApprove) {
      toast.error("부장 이상의 결재 권한자만 승인/반려할 수 있습니다.")
      return
    }

    const companyCode = appUser?.company_code
    if (!companyCode) return

    try {
      const approverName = `${appUser?.rank || "대표"}-${appUser?.user_name}`
      await updateDoc(doc(db, "Companies", companyCode, "Orders", orderId), {
        status: action,
        approved_by: approverName,
        updated_at: serverTimestamp()
      })
      toast.success(action === "APPROVED" ? "발주가 승인되었습니다." : "발주가 반려되었습니다.")
    } catch (e) {
      console.error(e)
      toast.error("처리에 실패했습니다.")
    }
  }

  const filteredOrders = orders.filter(o => {
    // Derive local date strings from created_at
    const orderDateObj = o.created_at?.toDate ? o.created_at.toDate() : new Date();
    const orderYear = orderDateObj.getFullYear();
    const orderMonthNum = (orderDateObj.getMonth() + 1).toString().padStart(2, '0');
    const orderDateNum = orderDateObj.getDate().toString().padStart(2, '0');
    const derivedMonth = `${orderYear}-${orderMonthNum}`;
    const derivedDate = `${orderYear}-${orderMonthNum}-${orderDateNum}`;

    if (selectedMonth && derivedMonth !== selectedMonth) {
      return false;
    }
    if (!viewWholeMonth && selectedDate && derivedDate !== selectedDate) {
      return false
    }
    if (filter !== "ALL" && o.status !== filter) return false
    if (searchTerm) {
      const term = searchTerm.toLowerCase()
      return o.item_name.toLowerCase().includes(term) || 
             o.target_client.toLowerCase().includes(term) || 
             o.requester_name.toLowerCase().includes(term)
    }
    return true
  })

  return (
    <div className="w-full max-w-[95%] mx-auto p-4 md:p-8 space-y-6 pb-20">
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black tracking-tight text-neutral-900 dark:text-white flex items-center gap-3">
            <FileCheck className="w-8 h-8 text-purple-600" />
            발주 결재함
          </h1>
          <p className="text-neutral-500 dark:text-neutral-400 mt-2 font-medium">
            발주(구매) 요청 내역을 확인하고 승인/반려합니다.
          </p>
        </div>
      </header>

      <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm overflow-hidden flex flex-col min-h-[500px]">
        {/* Filters */}
        <div className="p-4 border-b border-neutral-200 dark:border-neutral-800 flex flex-col gap-4 bg-neutral-50/50 dark:bg-neutral-950/50">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="flex items-center gap-3 w-full md:w-auto">
              <input 
                type="date" 
                value={selectedDate}
                onChange={(e) => {
                  const newDate = e.target.value
                  setSelectedDate(newDate)
                  if (newDate) {
                    setSelectedMonth(newDate.slice(0, 7)) // Auto-sync month
                  }
                }}
                className="px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-purple-500 text-sm"
              />
              <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-neutral-600 dark:text-neutral-400 select-none">
                <input 
                  type="checkbox" 
                  checked={viewWholeMonth} 
                  onChange={(e) => setViewWholeMonth(e.target.checked)} 
                  className="rounded border-neutral-300 text-purple-600 focus:ring-purple-500 w-4 h-4 cursor-pointer"
                />
                이달 전체 보기
              </label>
            </div>
            <div className="flex bg-neutral-200/50 dark:bg-neutral-800/50 p-1 rounded-xl w-full md:w-auto overflow-x-auto">
              {(["ALL", "PENDING", "APPROVED", "REJECTED"] as const).map(f => {
                const labels = { ALL: "전체보기", PENDING: "결재 대기", APPROVED: "승인됨", REJECTED: "반려됨" }
                return (
                  <button
                    key={f}
                    onClick={() => setFilter(f)}
                    className={`px-4 py-2 text-sm font-bold rounded-lg transition-colors whitespace-nowrap ${
                      filter === f 
                        ? "bg-white dark:bg-neutral-700 text-neutral-900 dark:text-white shadow-sm" 
                        : "text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
                    }`}
                  >
                    {labels[f]}
                  </button>
                )
              })}
            </div>
          </div>
          <div className="relative max-w-full w-full">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input 
              type="text" 
              placeholder="품명, 거래처, 요청자 검색..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-white dark:bg-neutral-900 dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-purple-500 transition-colors text-sm"
            />
          </div>
        </div>

        {/* List */}
        <div className="flex-1 overflow-auto p-4">
          {loading ? (
            <div className="flex flex-col items-center justify-center h-40 text-neutral-400">
              <span className="animate-pulse">데이터를 불러오는 중입니다...</span>
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-40 text-neutral-500 dark:text-neutral-400 space-y-2">
              <FileCheck className="w-10 h-10 text-neutral-300 dark:text-neutral-700" />
              <p>해당 조건의 발주 내역이 없습니다.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredOrders.map(order => (
                <div key={order.id} className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-4 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-neutral-950 hover:border-purple-300 dark:hover:border-purple-700 transition-colors group">
                  
                  {/* Info */}
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-2">
                      {order.status === "PENDING" && <span className="px-2.5 py-1 bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-400 rounded-full text-[10px] font-black flex items-center gap-1"><Clock className="w-3 h-3"/>결재 대기</span>}
                      {order.status === "APPROVED" && <span className="px-2.5 py-1 bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400 rounded-full text-[10px] font-black flex items-center gap-1"><CheckCircle2 className="w-3 h-3"/>승인됨</span>}
                      {order.status === "REJECTED" && <span className="px-2.5 py-1 bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400 rounded-full text-[10px] font-black flex items-center gap-1"><XCircle className="w-3 h-3"/>반려됨</span>}
                      <span className="text-xs text-neutral-400 dark:text-neutral-500 font-mono font-medium">
                        {order.created_at?.toDate ? order.created_at.toDate().toLocaleString() : "-"}
                      </span>
                    </div>

                    <h3 className="text-lg font-bold text-neutral-900 dark:text-white flex items-baseline gap-2 mb-1">
                      {order.item_name}
                      <span className="text-xl text-purple-600 dark:text-purple-400">{order.quantity}</span>
                      <span className="text-sm font-normal text-neutral-500">{order.unit}</span>
                    </h3>
                    
                    <p className="text-sm text-neutral-600 dark:text-neutral-400">
                      <span className="font-semibold text-neutral-700 dark:text-neutral-300">거래처:</span> {order.target_client} &middot; <span className="font-semibold text-neutral-700 dark:text-neutral-300">기안자:</span> {order.requester_rank}-{order.requester_name}
                    </p>
                  </div>

                  {/* Actions / Status Result */}
                  <div className="flex items-center md:justify-end gap-2 shrink-0">
                    {order.status === "PENDING" ? (
                      canApprove ? (
                        <>
                          <button 
                            onClick={() => handleAction(order.id, "REJECTED")}
                            className="px-4 py-2 text-sm font-bold text-red-600 bg-red-50 hover:bg-red-100 dark:bg-red-900/20 dark:text-red-400 dark:hover:bg-red-900/40 rounded-lg transition-colors"
                          >
                            반려
                          </button>
                          <button 
                            onClick={() => handleAction(order.id, "APPROVED")}
                            className="px-6 py-2 text-sm font-bold text-white bg-purple-600 hover:bg-purple-700 rounded-lg shadow-lg shadow-purple-500/20 transition-colors"
                          >
                            승인
                          </button>
                        </>
                      ) : (
                        <span className="text-sm font-medium text-neutral-500 bg-neutral-100 dark:bg-neutral-800 px-3 py-1.5 rounded-lg">결재 진행중</span>
                      )
                    ) : (
                      <div className="text-right">
                        <p className="text-xs text-neutral-400 mb-0.5">처리자</p>
                        <p className={`text-sm font-bold ${order.status === "APPROVED" ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}>
                          {order.approved_by || "시스템"}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
