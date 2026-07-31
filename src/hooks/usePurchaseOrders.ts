import { useState, useEffect } from "react"
import { useAuth, RankWeight } from "@/contexts/AuthContext"
import { db } from "@/lib/firebase"
import { collection, query, where, getDocs, addDoc, serverTimestamp, doc, updateDoc, onSnapshot, orderBy, limit, getDoc } from "firebase/firestore"
import { toast } from "sonner"

export interface Client {
  id: string
  client_name: string
}

export interface ApprovalStep {
  uid: string
  name: string
  rank: string
  status: "PENDING" | "APPROVED" | "SKIPPED"
  actual_approver_uid?: string
  actual_approver_name?: string
  approved_at?: any
  is_auto_approved?: boolean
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
  created_by: string
  branch: string
  memo?: string
  approval_line: ApprovalStep[]
  current_step_index: number
  pending_since?: string // for timeout check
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

    // Firestore Security Rules limit reads based on Custom Claims, so frontend query is simplified.
    // However, we still supply the correct where clause for good measure if needed.
    const isHQ = RankWeight[appUser.rank || '사원'] >= 50 || appUser.role === 'master'
    const qOrders = isHQ 
      ? query(collection(db, "Companies", companyCode, "PurchaseOrders"), orderBy("created_at", "desc"), limit(200))
      : query(collection(db, "Companies", companyCode, "PurchaseOrders"), where("branch", "==", appUser.branch || 'HQ'), orderBy("created_at", "desc"), limit(200))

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
          created_by: data.created_by || "",
          branch: data.branch || "HQ",
          memo: data.memo || "",
          approval_line: data.approval_line || [],
          current_step_index: data.current_step_index || 0,
          pending_since: data.pending_since?.toDate()?.toISOString() || null
        }
      }) as PurchaseOrder[]
      setPurchaseOrders(ordersData)
      setLoading(false)
    }, (err) => {
       console.error("Orders sync error:", err)
    })

    fetchSuppliers()
    return () => unsubOrders()
  }, [appUser])

  const fetchSuppliers = async () => {
    if (!appUser?.company_code) return
    try {
      const snap = await getDocs(collection(db, "Companies", appUser.company_code, "Clients"))
      setSuppliers(snap.docs.map(d => ({ id: d.id, client_name: d.data().client_name || "이름 없음" })))
    } catch (err) {
      console.error(err)
    }
  }

  const createPO = async (supplierId: string, requestDate: string, memo: string, items: POItem[], approvalLine: ApprovalStep[]) => {
    if (!appUser?.company_code || !supplierId || !requestDate) return false
    
    const supplier = suppliers.find(s => s.id === supplierId)
    
    const mappedItems = items.map((item, index) => ({
      item_id: `po_item_${index}`, 
      item_name: item.item_name,
      quantity: item.qty,
      price: item.unit_price
    }));

    try {
      const { auth } = await import('@/lib/firebase');
      const token = await auth.currentUser?.getIdToken();
      const idempotency_key = crypto.randomUUID();

      const response = await fetch('/api/trade/purchase-orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          idempotency_key,
          vendor_id: supplierId,
          vendor_name: supplier?.client_name || "Unknown",
          branch_id: appUser.branch || 'HQ',
          expected_date: requestDate,
          items: mappedItems
        })
      });

      if (!response.ok) {
        if (response.status === 409) {
           toast.error("이미 처리중인 요청입니다. (중복 방지)");
           return false;
        }
        throw new Error('API Request Failed');
      }
      
      toast.success("발주 기안이 성공적으로 상신되었습니다.")
      return true
    } catch (err) {
      console.error(err)
      toast.error("기안 상신 오류")
      return false
    }
  }

  const reserveApproval = async (po: PurchaseOrder) => {
    if (!appUser?.company_code) return false
    const newLine = [...po.approval_line]
    let found = false
    newLine.forEach(step => {
      if (step.uid === appUser.uid && step.status === 'PENDING') {
        step.is_auto_approved = true
        found = true
      }
    })
    if (!found) {
      toast.error("사전 예약을 걸 수 있는 권한이 없습니다.")
      return false
    }
    
    try {
      await updateDoc(doc(db, "Companies", appUser.company_code, "PurchaseOrders", po.id), { approval_line: newLine })
      toast.success("사전 결재 예약이 완료되었습니다. 내 차례가 오면 자동 승인됩니다.")
      return true
    } catch (e) {
      toast.error("결재 예약 실패")
      return false
    }
  }

  const approvePO = async (po: PurchaseOrder) => {
    if (!appUser?.company_code) return false
    if (po.created_by === appUser.uid) {
      toast.error("보안 위반: 본인이 상신한 기안은 직권 승인(대결)이 불가합니다.")
      return false
    }

    const currentStep = po.approval_line[po.current_step_index]
    const isCurrentApprover = currentStep?.uid === appUser.uid
    const isBranchManager = (appUser.rank === '지점장' || RankWeight[appUser.rank || '사원'] >= 50) && appUser.branch === po.branch
    const isHQAdmin = RankWeight[appUser.rank || '사원'] >= 50 || appUser.role === 'master'

    // Check Proxy Absence
    let canProxy = false
    if (!isCurrentApprover) {
      // 1. Time delay check (24h)
      const hoursPending = po.pending_since ? (Date.now() - new Date(po.pending_since).getTime()) / 3600000 : 0
      if (hoursPending >= 24) canProxy = true

      // 2. Fetch current approver profile for explicit vacation status
      try {
        const snap = await getDoc(doc(db, "Users", currentStep.uid))
        if (snap.exists() && snap.data().work_type === '휴가/부재중') canProxy = true
      } catch (e) { /* ignore */ }
    }

    if (!isCurrentApprover && !isBranchManager && !isHQAdmin && !canProxy) {
      toast.error("현재 대리 결재(Skip) 권한이 없습니다. (상급자 부재 또는 24시간 지연 시 활성화)")
      return false
    }

    const newLine = [...po.approval_line]
    let newIndex = po.current_step_index

    if (isBranchManager || isHQAdmin) {
      // 직권 최종 승인 (Force complete all)
      for (let i = newIndex; i < newLine.length; i++) {
        newLine[i].status = "SKIPPED"
        newLine[i].actual_approver_uid = appUser.uid
        newLine[i].actual_approver_name = appUser.user_name + " (직권 승인)"
        newLine[i].approved_at = new Date().toISOString()
      }
      newIndex = newLine.length // forces PENDING_INBOUND
    } else {
      // Normal or Proxy approve 1 step
      newLine[newIndex].status = "APPROVED"
      newLine[newIndex].actual_approver_uid = appUser.uid
      newLine[newIndex].actual_approver_name = isCurrentApprover ? appUser.user_name : `${appUser.user_name} (대리 결재)`
      newLine[newIndex].approved_at = new Date().toISOString()
      newIndex++

      // Domino auto-approve logic
      while (newIndex < newLine.length && newLine[newIndex].is_auto_approved) {
        newLine[newIndex].status = "APPROVED"
        newLine[newIndex].actual_approver_uid = newLine[newIndex].uid
        newLine[newIndex].actual_approver_name = newLine[newIndex].name + " (사전 예약 자동 승인)"
        newLine[newIndex].approved_at = new Date().toISOString()
        newIndex++
      }
    }

    const isFinished = newIndex >= newLine.length
    try {
      await updateDoc(doc(db, "Companies", appUser.company_code, "PurchaseOrders", po.id), {
        approval_line: newLine,
        current_step_index: newIndex,
        status: isFinished ? "PENDING_INBOUND" : "PENDING_APPROVAL",
        pending_since: serverTimestamp(),
        approved_at: isFinished ? serverTimestamp() : null,
        approved_by: isFinished ? appUser.uid : null
      })
      toast.success(isFinished ? "최종 결재가 완료되었습니다!" : "결재가 다음 단계로 넘어갔습니다.")
      return true
    } catch (err) {
      console.error(err)
      toast.error("결재 승인 실패")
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
      return []
    }
  }

  return { purchaseOrders, suppliers, loading, createPO, approvePO, reserveApproval, getPOItems }
}
