"use client"

import { useState, useEffect } from "react"
import { useAuth, RankWeight } from "@/contexts/AuthContext"
import { db } from "@/lib/firebase"
import { collection, query, where, onSnapshot, addDoc, getDocs, serverTimestamp } from "firebase/firestore"
import { toast } from "sonner"
import { FileCheck, CheckCircle2, XCircle, Clock, Search, Plus, Building2, Package } from "lucide-react"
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
}

interface InventoryItem {
  list_id: string
  item_id: string
  item_name: string
  sku_code: string
  unit: string
  quantity: number
  safety_stock: number
  status: string
  expiration_date?: string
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

  // Form State
  const [clients, setClients] = useState<{id: string, name: string}[]>([])
  const [allItems, setAllItems] = useState<InventoryItem[]>([])
  
  const [selectedItemKey, setSelectedItemKey] = useState("")
  const [orderQty, setOrderQty] = useState<number | "">("")
  const [selectedClient, setSelectedClient] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)

  // 1. Fetch Orders
  useEffect(() => {
    if (!appUser?.company_code) return
    const companyCode = appUser.company_code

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
  }, [appUser?.company_code])

  // 2. Fetch Clients & Items for Form
  useEffect(() => {
    if (!appUser?.company_code) return
    const companyCode = appUser.company_code

    // Clients
    const unsubClients = onSnapshot(query(collection(db, "Companies", companyCode, "Clients")), (snap) => {
      setClients(snap.docs.map(doc => ({id: doc.id, name: doc.data().client_name})))
    })

    // Items
    const fetchItems = async () => {
      try {
        const listsSnap = await getDocs(query(collection(db, "Companies", companyCode, "Inventory_Lists")))
        const itemsList: InventoryItem[] = []
        for (const listDoc of listsSnap.docs) {
          const itemsSnap = await getDocs(collection(db, "Companies", companyCode, "Lists", listDoc.id, "Items"))
          itemsSnap.forEach(itemDoc => {
            const data = itemDoc.data()
            itemsList.push({
              list_id: listDoc.id,
              item_id: itemDoc.id,
              item_name: data.item_name,
              sku_code: data.sku_code || "",
              unit: data.unit || "개",
              quantity: data.quantity || 0,
              safety_stock: data.safety_stock || 0,
              status: data.status || "NORMAL",
              expiration_date: data.expiration_date
            })
          })
        }
        // sort by name
        itemsList.sort((a, b) => a.item_name.localeCompare(b.item_name))
        setAllItems(itemsList)
      } catch (e) {
        console.error("Failed to fetch items:", e)
      }
    }
    fetchItems()

    return () => unsubClients()
  }, [appUser?.company_code])

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedItemKey || !orderQty || !selectedClient.trim()) return
    
    const qtyNum = Number(orderQty)
    if (isNaN(qtyNum) || qtyNum <= 0) {
      toast.error("올바른 수량을 입력해주세요.")
      return
    }

    const [listId, itemId] = selectedItemKey.split("|")
    const targetItem = allItems.find(i => i.list_id === listId && i.item_id === itemId)
    if (!targetItem) {
      toast.error("선택한 자재 정보를 찾을 수 없습니다.")
      return
    }

    setIsSubmitting(true)
    try {
      const nowStr = new Date().toISOString()
      const currentMonth = nowStr.slice(0, 7)
      const currentDate = nowStr.slice(0, 10)

      const companyCode = appUser?.company_code
      if (!companyCode) return
      await addDoc(collection(db, "Companies", companyCode, "Orders"), {
        company_code: appUser?.company_code,
        list_id: targetItem.list_id,
        item_id: targetItem.item_id,
        item_name: targetItem.item_name,
        sku_code: targetItem.sku_code,
        unit: targetItem.unit,
        // price: targetItem.price || 0,
        quantity: qtyNum,
        target_client: selectedClient.trim(),
        requester_uid: appUser?.uid,
        requester_name: appUser?.user_name,
        requester_rank: appUser?.rank || "사원",
        status: "PENDING",
        created_at: serverTimestamp(),
        month: currentMonth,
        date: currentDate
      })
      toast.success("발주 기안이 상신되었습니다.")
      setSelectedItemKey("")
      setOrderQty("")
      setSelectedClient("")
    } catch (e) {
      console.error(e)
      toast.error("발주 기안 상신에 실패했습니다.")
    } finally {
      setIsSubmitting(false)
    }
  }

  // Calculate Recommended Items
  const isExpiringSoon = (dateString?: string) => {
    if (!dateString) return false
    const expDate = new Date(dateString)
    const today = new Date()
    const diffDays = Math.ceil((expDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
    return diffDays >= 0 && diffDays <= 30
  }

  const recommendedItems = allItems.filter(item => {
    const isShortage = item.status === "SHORTAGE" || item.status === "OUT_OF_STOCK" || (item.quantity <= (item.safety_stock || 0))
    const isExpiring = isExpiringSoon(item.expiration_date)
    return isShortage || isExpiring
  })

  return (
    <div className="w-full max-w-[95%] mx-auto p-4 md:p-8 space-y-8 pb-20">
      <header>
        <h1 className="text-3xl font-black tracking-tight text-neutral-900 dark:text-white flex items-center gap-3">
          <FileCheck className="w-8 h-8 text-purple-600" />
          발주 신청함
        </h1>
        <p className="text-neutral-500 dark:text-neutral-400 mt-2 font-medium">
          필요한 자재를 발주 신청하고, 재고 부족 알람을 확인하여 바로 발주합니다.
        </p>
      </header>

      {/* Order Form Section */}
      <section className="bg-white dark:bg-neutral-900 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm animate-in fade-in slide-in-from-bottom-4 duration-500">
        <h2 className="text-lg font-bold text-neutral-900 dark:text-white flex items-center gap-2 mb-6">
          <Plus className="w-5 h-5 text-purple-600" />
          새 발주 기안 작성
        </h2>
        
        <form onSubmit={handleSubmitOrder} className="flex flex-col md:flex-row gap-4 items-end">
          {/* Item Select */}
          <div className="flex-1 w-full">
            <label className="block text-sm font-bold text-neutral-700 dark:text-neutral-300 mb-1.5 flex items-center gap-1.5">
              <Package className="w-4 h-4 text-neutral-400" /> 자재 선택 <span className="text-red-500">*</span>
            </label>
            <select
              required
              value={selectedItemKey}
              onChange={(e) => setSelectedItemKey(e.target.value)}
              className="w-full p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 transition-shadow text-sm"
            >
              <option value="">발주할 자재를 선택하세요</option>
              {allItems.map(item => (
                <option key={`${item.list_id}|${item.item_id}`} value={`${item.list_id}|${item.item_id}`}>
                  {item.item_name} {item.sku_code ? `(${item.sku_code})` : ""}
                </option>
              ))}
            </select>
          </div>

          {/* Quantity */}
          <div className="w-full md:w-32 shrink-0">
            <label className="block text-sm font-bold text-neutral-700 dark:text-neutral-300 mb-1.5">
              수량 <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <input
                type="number"
                min="1"
                required
                value={orderQty}
                onChange={(e) => setOrderQty(e.target.value === "" ? "" : Number(e.target.value))}
                placeholder="0"
                className="w-full p-3 text-right bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 transition-shadow text-sm font-bold"
              />
            </div>
          </div>

          {/* Client Select */}
          <div className="flex-1 w-full">
            <label className="block text-sm font-bold text-neutral-700 dark:text-neutral-300 mb-1.5 flex items-center gap-1.5">
              <Building2 className="w-4 h-4 text-neutral-400" /> 요청 거래처 <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              list="client_list_orders"
              required
              placeholder="거래처 검색 또는 직접 입력"
              value={selectedClient}
              onChange={(e) => setSelectedClient(e.target.value)}
              className="w-full p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 transition-shadow text-sm"
            />
            <datalist id="client_list_orders">
              {clients.map(c => (
                <option key={c.id} value={c.name} />
              ))}
            </datalist>
          </div>

          <button
            type="submit"
            disabled={isSubmitting || !selectedItemKey || !orderQty || !selectedClient}
            className="w-full md:w-auto px-6 py-3 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-xl transition-all active:scale-95 disabled:opacity-50 disabled:active:scale-100 shadow-lg shadow-purple-500/30 flex items-center justify-center gap-2"
          >
            {isSubmitting ? "처리중..." : "결재 올리기"}
          </button>
        </form>
      </section>

      {/* Recommendation Section */}
      <section className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm overflow-hidden flex flex-col min-h-[500px]">
        <div className="p-4 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-950/50">
          <h2 className="text-lg font-bold text-neutral-900 dark:text-white flex items-center gap-2">
            <span className="relative flex h-3 w-3">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500"></span>
            </span>
            스마트 발주 추천 (재고 부족 및 유통기한 임박)
          </h2>
        </div>

        <div className="flex-1 p-4 bg-neutral-50/30 dark:bg-neutral-900/30">
          {recommendedItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-40 text-neutral-500 dark:text-neutral-400 space-y-2">
              <CheckCircle2 className="w-10 h-10 text-neutral-300 dark:text-neutral-700" />
              <p>모든 자재의 상태가 양호합니다! 발주가 시급한 항목이 없습니다.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {recommendedItems.map(item => {
                const isShortage = item.quantity <= (item.safety_stock || 0)
                const isExpiring = isExpiringSoon(item.expiration_date)
                
                return (
                  <div key={`${item.list_id}|${item.item_id}`} className="bg-white dark:bg-neutral-950 p-4 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:border-purple-300 dark:hover:border-purple-700 transition-colors shadow-sm flex flex-col">
                    <div className="flex items-start justify-between mb-3">
                      <h3 className="font-bold text-neutral-900 dark:text-white flex-1">{item.item_name}</h3>
                      <div className="flex flex-col gap-1 items-end shrink-0 ml-2">
                        {isShortage && <span className="px-2 py-0.5 bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400 rounded text-[10px] font-black">재고부족</span>}
                        {isExpiring && <span className="px-2 py-0.5 bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-400 rounded text-[10px] font-black">기한임박</span>}
                      </div>
                    </div>
                    
                    <div className="space-y-1 mb-4 flex-1">
                      <div className="flex justify-between text-sm">
                        <span className="text-neutral-500">현재 재고:</span>
                        <span className="font-bold text-neutral-900 dark:text-white">{item.quantity} {item.unit}</span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-neutral-500">안전 재고:</span>
                        <span className="text-neutral-700 dark:text-neutral-300">{item.safety_stock || 0} {item.unit}</span>
                      </div>
                      {item.expiration_date && (
                        <div className="flex justify-between text-sm">
                          <span className="text-neutral-500">유통 기한:</span>
                          <span className={`font-medium ${isExpiring ? 'text-orange-600 dark:text-orange-400' : 'text-neutral-700 dark:text-neutral-300'}`}>
                            {item.expiration_date}
                          </span>
                        </div>
                      )}
                    </div>
                    
                    <button
                      onClick={() => {
                        setSelectedItemKey(`${item.list_id}|${item.item_id}`)
                        // Calculate suggested order qty (safety stock * 2 - current qty)
                        const suggestQty = Math.max((item.safety_stock || 10) * 2 - item.quantity, 1)
                        setOrderQty(suggestQty)
                        window.scrollTo({ top: 0, behavior: 'smooth' })
                      }}
                      className="w-full py-2 bg-neutral-100 hover:bg-purple-50 text-neutral-700 hover:text-purple-700 dark:bg-neutral-800 dark:hover:bg-purple-900/30 dark:text-neutral-300 dark:hover:text-purple-400 font-bold rounded-lg transition-colors text-sm border border-transparent hover:border-purple-200 dark:hover:border-purple-800"
                    >
                      발주서에 담기
                    </button>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
