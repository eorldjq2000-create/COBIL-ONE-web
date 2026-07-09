"use client"

import { useState, useEffect } from "react"
import { useAuth } from "@/contexts/AuthContext"
import { db } from "@/lib/firebase"
import { collection, query, where, onSnapshot } from "firebase/firestore"
import { FileCheck, Search, Mail } from "lucide-react"
import { getPlanLimits } from "@/lib/planLimits"
import Link from "next/link"

interface Order {
  id: string
  list_id: string
  item_id: string
  item_name: string
  sku_code: string
  unit: string
  price?: number
  quantity: number
  target_client: string
  requester_name: string
  status: "PENDING" | "APPROVED" | "REJECTED"
  approved_by?: string
  created_at: any
  month?: string
  date?: string
}

interface Client {
  id: string
  client_name: string
  email: string
}

export default function ApprovedOrdersPage() {
  const { appUser } = useAuth()
  const [orders, setOrders] = useState<Order[]>([])
  const [clients, setClients] = useState<Client[]>([])
  const [loading, setLoading] = useState(true)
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
    if (!appUser?.company_code || !selectedMonth) return
    const companyCode = appUser.company_code
    setLoading(true)

    const q = query(
      collection(db, "Companies", companyCode, "Orders"),
      where("status", "==", "APPROVED")
    )

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Order[]
      
      data.sort((a, b) => {
        const timeA = a.created_at?.toMillis ? a.created_at.toMillis() : 0
        const timeB = b.created_at?.toMillis ? b.created_at.toMillis() : 0
        return timeB - timeA // Sort descending
      })
      
      setOrders(data)
      setLoading(false)
    })

    return () => unsubscribe()
  }, [appUser?.company_code, selectedMonth])

  // 거래처 이메일 목록 로드
  useEffect(() => {
    if (!appUser?.company_code) return
    const companyCode = appUser.company_code
    const q = query(collection(db, "Companies", companyCode, "Clients"))
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setClients(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Client)))
    })
    return () => unsubscribe()
  }, [appUser?.company_code])

  const handleSendGroupEmail = async (clientName: string, clientOrders: Order[]) => {
    // 거래처 이름과 일치하는 클라이언트 이메일 찾기
    const clientEmail = clients.find(
      c => c.client_name === clientName
    )?.email || ""

    const subject = encodeURIComponent(`[발주서] ${clientName} 발주 요청 건`)
    const toParam = clientEmail ? `&to=${encodeURIComponent(clientEmail)}` : ""
    const gmailUrl = `https://mail.google.com/mail/?view=cm&fs=1${toParam}&su=${subject}`

    const totalPrice = clientOrders.reduce((sum, o) => sum + ((o.price || 0) * o.quantity), 0);
    const totalQuantity = clientOrders.reduce((sum, o) => sum + o.quantity, 0);

    const rowsHtml = clientOrders.map((order, idx) => `
      <tr>
        <td style="border: 1px solid #ddd; padding: 10px;">${idx + 1}</td>
        <td style="border: 1px solid #ddd; padding: 10px; text-align: left;">${order.item_name} ${order.sku_code ? `(${order.sku_code})` : ''}</td>
        <td style="border: 1px solid #ddd; padding: 10px;">${order.quantity}</td>
        <td style="border: 1px solid #ddd; padding: 10px;">${order.price ? order.price.toLocaleString() : '-'}</td>
        <td style="border: 1px solid #ddd; padding: 10px;">${order.price ? (order.price * order.quantity).toLocaleString() : '-'}</td>
        <td style="border: 1px solid #ddd; padding: 10px;">${order.unit}</td>
      </tr>
    `).join('');

    const emptyRowsCount = Math.max(0, 5 - clientOrders.length);
    const emptyRowsHtml = Array.from({ length: emptyRowsCount }).map((_, i) => `
      <tr>
        <td style="border: 1px solid #ddd; padding: 10px;">${clientOrders.length + i + 1}</td><td style="border: 1px solid #ddd; padding: 10px;"></td><td style="border: 1px solid #ddd; padding: 10px;"></td><td style="border: 1px solid #ddd; padding: 10px;"></td><td style="border: 1px solid #ddd; padding: 10px;"></td><td style="border: 1px solid #ddd; padding: 10px;"></td>
      </tr>
    `).join('');

    // HTML 발주서 양식 생성
    const htmlString = `
<div style="font-family: 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif; max-width: 800px; color: #333;">
  <h2 style="color: #1e3a5f; border-bottom: 2px solid #1e3a5f; padding-bottom: 8px;">발주서</h2>
  
  <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 14px;">
    <tbody>
      <tr>
        <th style="border: 1px solid #ddd; padding: 10px; background: #f8fafc; text-align: left; width: 15%;">발주담당자</th>
        <td style="border: 1px solid #ddd; padding: 10px; width: 35%;">${appUser?.user_name || "담당자"}</td>
        <th style="border: 1px solid #ddd; padding: 10px; background: #f8fafc; text-align: left; width: 15%;">공급사명</th>
        <td style="border: 1px solid #ddd; padding: 10px; width: 35%;">${clientName}</td>
      </tr>
      <tr>
        <th style="border: 1px solid #ddd; padding: 10px; background: #f8fafc; text-align: left;">발주일자</th>
        <td style="border: 1px solid #ddd; padding: 10px;" colspan="3">${new Date().toISOString().slice(0, 10)}</td>
      </tr>
    </tbody>
  </table>

  <table style="width: 100%; border-collapse: collapse; font-size: 14px; text-align: center;">
    <thead>
      <tr>
        <th style="border: 1px solid #cbd5e1; padding: 12px; background: #1e3a5f; color: #fff; width: 5%;">ID</th>
        <th style="border: 1px solid #cbd5e1; padding: 12px; background: #1e3a5f; color: #fff; width: 45%;">품명 및 규격</th>
        <th style="border: 1px solid #cbd5e1; padding: 12px; background: #1e3a5f; color: #fff; width: 10%;">수량</th>
        <th style="border: 1px solid #cbd5e1; padding: 12px; background: #1e3a5f; color: #fff; width: 15%;">단가</th>
        <th style="border: 1px solid #cbd5e1; padding: 12px; background: #1e3a5f; color: #fff; width: 15%;">공급가액</th>
        <th style="border: 1px solid #cbd5e1; padding: 12px; background: #1e3a5f; color: #fff; width: 10%;">비고</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
      ${emptyRowsHtml}
    </tbody>
    <tfoot>
      <tr>
        <th style="border: 1px solid #ddd; padding: 10px; background: #f8fafc;" colspan="2">합계</th>
        <th style="border: 1px solid #ddd; padding: 10px; background: #f8fafc;">${totalQuantity}</th>
        <th style="border: 1px solid #ddd; padding: 10px; background: #f8fafc;"></th>
        <th style="border: 1px solid #ddd; padding: 10px; background: #f8fafc;">${totalPrice > 0 ? totalPrice.toLocaleString() : '-'}</th>
        <th style="border: 1px solid #ddd; padding: 10px; background: #f8fafc;"></th>
      </tr>
    </tfoot>
  </table>
  <p style="margin-top: 20px; font-size: 14px; color: #555;">
    위와 같이 발주를 요청하오니, 확인 후 진행 부탁드립니다.<br><br>
    <strong>${appUser?.company_name || ""}</strong> 담당자 올림
  </p>
</div>`;

    try {
      const blobHtml = new Blob([htmlString], { type: 'text/html' });
      const blobText = new Blob([htmlString.replace(/<[^>]+>/g, '')], { type: 'text/plain' });
      const clipboardItem = new ClipboardItem({
        'text/html': blobHtml,
        'text/plain': blobText,
      });
      await navigator.clipboard.write([clipboardItem]);
      alert("발주서 양식이 클립보드에 복사되었습니다!\n이메일 창이 열리면 본문에 '붙여넣기(Ctrl+V 혹은 Cmd+V)' 해주세요.");
    } catch (err) {
      console.error("클립보드 복사 실패", err);
      alert("양식 복사에 실패했습니다. 권한을 확인해주세요.");
    }
    
    window.open(gmailUrl, '_blank')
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
    if (searchTerm) {
      const term = searchTerm.toLowerCase()
      return o.item_name.toLowerCase().includes(term) || 
             o.target_client.toLowerCase().includes(term)
    }
    return true
  })

  // 그룹핑된 발주 목록 (업체명 기준)
  const groupedOrders = filteredOrders.reduce((acc, order) => {
    if (!acc[order.target_client]) acc[order.target_client] = []
    acc[order.target_client].push(order)
    return acc
  }, {} as Record<string, Order[]>)

  return (
    <div className="w-full max-w-[95%] mx-auto p-4 md:p-8 space-y-6 pb-20">
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black tracking-tight text-neutral-900 dark:text-white flex items-center gap-3">
            <FileCheck className="w-8 h-8 text-purple-600" />
            발주
          </h1>
          <p className="text-neutral-500 dark:text-neutral-400 mt-2 font-medium">
            결재가 완료된 발주 목록입니다. 거래처로 이메일을 발송하세요.
          </p>
        </div>
      </header>

      <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm overflow-hidden flex flex-col min-h-[500px]">
        {/* Filters */}
        <div className="p-4 border-b border-neutral-200 dark:border-neutral-800 flex flex-col md:flex-row gap-4 items-center justify-between bg-neutral-50/50 dark:bg-neutral-950/50">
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
          <div className="relative max-w-xs w-full">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input 
              type="text" 
              placeholder="품명, 거래처 검색..." 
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
              <p>승인된 발주 내역이 없습니다.</p>
            </div>
          ) : (
            <div className="space-y-6">
              {Object.entries(groupedOrders).map(([clientName, clientOrders]) => (
                <div key={clientName} className="border border-neutral-200 dark:border-neutral-800 rounded-xl bg-white dark:bg-neutral-950 overflow-hidden shadow-sm">
                  <div className="bg-neutral-50 dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <h3 className="text-xl font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                      <span className="w-3 h-3 rounded-full bg-purple-500"></span>
                      {clientName} <span className="text-sm font-normal text-neutral-500">({clientOrders.length}건)</span>
                    </h3>
                    <button 
                      onClick={() => handleSendGroupEmail(clientName, clientOrders)}
                      className="flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-md shadow-blue-500/20 transition-all active:scale-95"
                    >
                      <Mail className="w-4 h-4" />
                      이메일 일괄 발송
                    </button>
                  </div>
                  
                  <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
                    {clientOrders.map(order => (
                      <div key={order.id} className="p-4 hover:bg-neutral-50 dark:hover:bg-neutral-900/50 transition-colors group">
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 mb-1">
                          <h4 className="text-base font-bold text-neutral-800 dark:text-neutral-100">
                            {order.item_name}
                          </h4>
                          <div className="flex items-center gap-4">
                            <div className="text-right">
                              <span className="text-lg font-bold text-purple-600 dark:text-purple-400">{order.quantity}</span>
                              <span className="text-sm font-normal text-neutral-500 ml-1">{order.unit}</span>
                            </div>
                            <button 
                              onClick={() => handleSendGroupEmail(clientName, [order])}
                              className="opacity-0 group-hover:opacity-100 flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-bold text-blue-600 bg-blue-50 hover:bg-blue-100 dark:bg-blue-900/30 dark:text-blue-400 dark:hover:bg-blue-900/50 rounded-lg transition-all"
                            >
                              <Mail className="w-3 h-3" />
                              개별 발송
                            </button>
                          </div>
                        </div>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 flex justify-between">
                          <span>승인자: {order.approved_by || "시스템"}</span>
                          <span className="font-mono">
                            {order.created_at?.toDate ? order.created_at.toDate().toLocaleString() : "-"}
                          </span>
                        </p>
                      </div>
                    ))}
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
