import { useState, useEffect } from "react"
import { useAuth } from "@/contexts/AuthContext"
import { db } from "@/lib/firebase"
import { collection, query, where, getDocs, addDoc, serverTimestamp, doc, updateDoc, onSnapshot, orderBy, limit, startAfter } from "firebase/firestore"
import { toast } from "sonner"

export interface Client {
  id: string
  client_name: string
}

export interface Estimate {
  id: string
  estimate_number: string
  client_id: string
  client_name: string
  total_amount: number
}

export interface SalesOrder {
  id: string
  order_number: string
  client_id: string
  client_name: string
  estimate_id: string | null
  estimate_number: string | null
  total_amount: number
  delivery_date: string
  status: "PENDING" | "SHIPPED" | "CANCELLED"
  created_at: string
  memo?: string
}

export interface OrderItem {
  item_name: string
  qty: number
  unit_price: number
}

export function useSalesOrders() {
  const { appUser } = { appUser: null, ...useAuth() }
  const [salesOrders, setSalesOrders] = useState<SalesOrder[]>([])
  const [clients, setClients] = useState<Client[]>([])
  const [estimates, setEstimates] = useState<Estimate[]>([])
  const [loading, setLoading] = useState(true)
  
  const [lastVisible, setLastVisible] = useState<any>(null)
  const [hasMore, setHasMore] = useState(true)
  const [isLoadingMore, setIsLoadingMore] = useState(false)

  useEffect(() => {
    if (!appUser?.company_code) return
    const companyCode = appUser.company_code

    const qOrders = query(
      collection(db, "Companies", companyCode, "SalesOrders"),
      orderBy("created_at", "desc"),
      limit(50)
    )
    const unsubOrders = onSnapshot(qOrders, (snapshot) => {
      const ordersData = snapshot.docs.map(d => {
        const data = d.data()
        return {
          id: d.id,
          order_number: data.order_number || `SO-${d.id.substring(0, 8)}`,
          client_id: data.client_id || "",
          client_name: data.client_name || "",
          estimate_id: data.estimate_id || null,
          estimate_number: data.estimate_number || null,
          total_amount: data.total_amount ?? 0,
          delivery_date: data.delivery_date || "",
          status: data.status || "PENDING",
          created_at: data.created_at?.toDate()?.toISOString() || new Date().toISOString(),
          memo: data.memo || ""
        }
      }) as SalesOrder[]
      setSalesOrders(ordersData)
      if (snapshot.docs.length > 0) {
        setLastVisible(snapshot.docs[snapshot.docs.length - 1])
      }
      setHasMore(snapshot.docs.length === 50)
      setLoading(false)
    })

    fetchClientsAndEstimates()

    return () => unsubOrders()
  }, [appUser?.company_code])

  const fetchClientsAndEstimates = async () => {
    if (!appUser?.company_code) return
    const companyCode = appUser.company_code
    try {
      const clientsQ = query(collection(db, "Companies", companyCode, "Clients"), limit(100))
      const clientsSnap = await getDocs(clientsQ)
      setClients(clientsSnap.docs.map(d => ({ id: d.id, client_name: d.data().client_name || "이름 없음" })))

      const estQ = query(collection(db, "Companies", companyCode, "Estimates"), where("status", "==", "ACCEPTED"), limit(100))
      const estSnap = await getDocs(estQ)
      setEstimates(estSnap.docs.map(d => ({
        id: d.id,
        estimate_number: d.data().estimate_number || "",
        client_id: d.data().client_id || "",
        client_name: d.data().client_name || "",
        total_amount: d.data().total_amount || 0
      })))
    } catch (err) {
      console.error(err)
    }
  }

  const createOrder = async (clientId: string, estimateId: string, deliveryDate: string, memo: string, items: OrderItem[]) => {
    if (!appUser?.company_code || !clientId || !deliveryDate) {
      toast.error("필수 정보를 입력해 주세요.")
      return false
    }

    const companyCode = appUser.company_code
    const client = clients.find(c => c.id === clientId)
    const estimate = estimates.find(e => e.id === estimateId)
    const total = items.reduce((sum, item) => sum + (item.qty * item.unit_price), 0)
    const orderNum = `SO-${Date.now().toString().substring(6)}`

    try {
      const orderRef = await addDoc(collection(db, "Companies", companyCode, "SalesOrders"), {
        order_number: orderNum,
        client_id: clientId,
        client_name: client?.client_name || "Unknown",
        estimate_id: estimateId === "NONE" ? null : estimateId,
        estimate_number: estimateId === "NONE" ? null : estimate?.estimate_number,
        total_amount: total,
        delivery_date: deliveryDate,
        status: "PENDING",
        memo: memo.trim(),
        created_at: serverTimestamp(),
        created_by: appUser.uid
      })

      await Promise.all(
        items.map(item =>
          addDoc(collection(db, "Companies", companyCode, "SalesOrders", orderRef.id, "Items"), {
            item_name: item.item_name,
            qty: item.qty,
            unit_price: item.unit_price,
            created_at: serverTimestamp()
          })
        )
      )

      toast.success(`수주 번호 ${orderNum} 건 등록이 완수되었습니다.`)
      return true
    } catch (err) {
      console.error(err)
      toast.error("수주 등록 도중 오류가 발생했습니다.")
      return false
    }
  }

  const getOrderItems = async (orderId: string) => {
    if (!appUser?.company_code) return []
    try {
      const snap = await getDocs(collection(db, "Companies", appUser.company_code, "SalesOrders", orderId, "Items"))
      return snap.docs.map(d => d.data() as OrderItem)
    } catch (err) {
      console.error(err)
      toast.error("수주서 상세 품목 로드 실패")
      return []
    }
  }

  const loadMore = async () => {
    if (!appUser?.company_code || !lastVisible || !hasMore || isLoadingMore) return

    setIsLoadingMore(true)
    try {
      const nextQ = query(
        collection(db, "Companies", appUser.company_code, "SalesOrders"),
        orderBy("created_at", "desc"),
        startAfter(lastVisible),
        limit(50)
      )
      const snapshot = await getDocs(nextQ)
      const ordersData = snapshot.docs.map(d => {
        const data = d.data()
        return {
          id: d.id,
          order_number: data.order_number || `SO-${d.id.substring(0, 8)}`,
          client_id: data.client_id || "",
          client_name: data.client_name || "",
          estimate_id: data.estimate_id || null,
          estimate_number: data.estimate_number || null,
          total_amount: data.total_amount ?? 0,
          delivery_date: data.delivery_date || "",
          status: data.status || "PENDING",
          created_at: data.created_at?.toDate()?.toISOString() || new Date().toISOString(),
          memo: data.memo || ""
        }
      }) as SalesOrder[]

      setSalesOrders(prev => {
        const newOrders = [...prev]
        ordersData.forEach(item => {
          if (!newOrders.some(e => e.id === item.id)) newOrders.push(item)
        })
        return newOrders
      })

      if (snapshot.docs.length > 0) {
        setLastVisible(snapshot.docs[snapshot.docs.length - 1])
      }
      setHasMore(snapshot.docs.length === 50)
    } catch (err) {
      console.error(err)
    } finally {
      setIsLoadingMore(false)
    }
  }

  return {
    salesOrders,
    clients,
    estimates,
    loading,
    hasMore,
    isLoadingMore,
    loadMore,
    createOrder,
    getOrderItems
  }
}
