import { useState, useEffect } from "react"
import { useAuth } from "@/contexts/AuthContext"
import { db } from "@/lib/firebase"
import { collection, query, where, getDocs, addDoc, serverTimestamp, doc, updateDoc, onSnapshot, orderBy, limit } from "firebase/firestore"
import { toast } from "sonner"

export interface Client {
  id: string
  client_name: string
}

export interface PurchaseOrder {
  id: string
  po_number: string
  supplier_id: string
  supplier_name: string
  total_amount: number
  request_date: string
  status: "PENDING_APPROVAL" | "PENDING_INBOUND" | "COMPLETED" | "CANCELLED"
  created_at: string
  memo?: string
}

export interface POItem {
  item_name: string
  sku_code: string
  qty: number
  unit_price: number
}

export function usePurchaseOrders() {
  const { appUser } = { appUser: null, ...useAuth() }
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([])
  const [suppliers, setSuppliers] = useState<Client[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!appUser?.company_code) return
    const companyCode = appUser.company_code

    const qOrders = query(
      collection(db, "Companies", companyCode, "PurchaseOrders"),
      orderBy("created_at", "desc"),
      limit(200)
    )
    const unsubOrders = onSnapshot(qOrders, (snapshot) => {
      const ordersData = snapshot.docs.map(d => {
        const data = d.data()
        return {
          id: d.id,
          po_number: data.po_number || `PO-${d.id.substring(0, 8)}`,
          supplier_id: data.supplier_id || "",
          supplier_name: data.supplier_name || "",
          total_amount: data.total_amount ?? 0,
          request_date: data.request_date || "",
          status: data.status || "PENDING_APPROVAL",
          created_at: data.created_at?.toDate()?.toISOString() || new Date().toISOString(),
          memo: data.memo || ""
        }
      }) as PurchaseOrder[]
      setPurchaseOrders(ordersData)
      setLoading(false)
    })

    fetchSuppliers()

    return () => unsubOrders()
  }, [appUser?.company_code])

  const fetchSuppliers = async () => {
    if (!appUser?.company_code) return
    const companyCode = appUser.company_code
    try {
      const snap = await getDocs(collection(db, "Companies", companyCode, "Clients"))
      setSuppliers(snap.docs.map(d => ({ id: d.id, client_name: d.data().client_name || "이름 없음" })))
    } catch (err) {
      console.error(err)
    }
  }

  const createPO = async (supplierId: string, requestDate: string, memo: string, items: POItem[]) => {
    if (!appUser?.company_code || !supplierId || !requestDate) {
      toast.error("필수 정보를 입력해 주세요.")
      return false
    }

    const companyCode = appUser.company_code
    const supplier = suppliers.find(s => s.id === supplierId)
    const total = items.reduce((sum, item) => sum + (item.qty * item.unit_price), 0)
    const poNum = `PO-${Date.now().toString().substring(6)}`

    try {
      const poRef = await addDoc(collection(db, "Companies", companyCode, "PurchaseOrders"), {
        po_number: poNum,
        supplier_id: supplierId,
        supplier_name: supplier?.client_name || "Unknown",
        total_amount: total,
        request_date: requestDate,
        status: "PENDING_APPROVAL",
        memo: memo.trim(),
        created_at: serverTimestamp(),
        created_by: appUser.uid
      })

      await Promise.all(
        items.map(item =>
          addDoc(collection(db, "Companies", companyCode, "PurchaseOrders", poRef.id, "Items"), {
            item_name: item.item_name,
            sku_code: item.sku_code,
            qty: item.qty,
            unit_price: item.unit_price,
            created_at: serverTimestamp()
          })
        )
      )

      toast.success(`발주 기안 번호 ${poNum} 건이 상신되었습니다.`)
      return true
    } catch (err) {
      console.error(err)
      toast.error("발주 기안 중 오류가 발생했습니다.")
      return false
    }
  }

  const approvePO = async (po: PurchaseOrder) => {
    if (!appUser?.company_code) return false
    if (!confirm(`발주서 [${po.po_number}]를 승인하여 납기 대기(PENDING_INBOUND) 상태로 변환합니까?`)) return false

    try {
      const companyCode = appUser.company_code
      const poRef = doc(db, "Companies", companyCode, "PurchaseOrders", po.id)
      await updateDoc(poRef, {
        status: "PENDING_INBOUND",
        approved_at: serverTimestamp(),
        approved_by: appUser.uid
      })
      toast.success("발주서 승인이 완료되었습니다. 입고대기 연동 상태가 활성화되었습니다.")
      return true
    } catch (err) {
      console.error(err)
      toast.error("발주서 승인 중 오류가 발생했습니다.")
      return false
    }
  }

  const getPOItems = async (poId: string) => {
    if (!appUser?.company_code) return []
    try {
      const snap = await getDocs(collection(db, "Companies", appUser.company_code, "PurchaseOrders", poId, "Items"))
      return snap.docs.map(d => d.data() as POItem)
    } catch (err) {
      console.error(err)
      toast.error("발주서 상세 품목 로드 실패")
      return []
    }
  }

  return {
    purchaseOrders,
    suppliers,
    loading,
    createPO,
    approvePO,
    getPOItems
  }
}
