import { useState, useEffect } from "react"
import { useAuth, RankWeight } from "@/contexts/AuthContext"
import { db } from "@/lib/firebase"
import { collection, query, where, getDocs, addDoc, serverTimestamp, doc, updateDoc, onSnapshot, orderBy, limit, getDoc } from "firebase/firestore"
import { toast } from "sonner"
import { useApiClient } from "@/lib/apiClient"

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
  item_id?: string
  item_name: string
  sku_code: string
  qty: number
  unit_price: number
}

export function usePurchaseOrders() {
  const { appUser } = { appUser: null, ...useAuth() }
  const apiFetch = useApiClient();
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([])
  const [suppliers, setSuppliers] = useState<Client[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!appUser?.company_code) return
    const company_code = appUser.company_code

    // Firestore Security Rules limit reads based on Custom Claims, so frontend query is simplified.
    // However, we still supply the correct where clause for good measure if needed.
    const isHQ = RankWeight[appUser.rank || '사원'] >= 50 || appUser.role === 'master'
    const qOrders = isHQ
      ? query(collection(db, "Companies", company_code, "PurchaseOrders"), orderBy("created_at", "desc"), limit(200))
      : query(collection(db, "Companies", company_code, "PurchaseOrders"), where("branch", "==", appUser.branch || 'HQ'), orderBy("created_at", "desc"), limit(200))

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
      const idempotency_key = crypto.randomUUID();

      const response = await apiFetch('/api/trade/purchase-orders', {
        method: 'POST',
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
    if (!appUser?.company_code) return false;
    try {
      const response = await apiFetch('/api/scm/purchase-orders/approve', {
        method: 'POST',
        body: JSON.stringify({ poId: po.id, action: 'reserve' })
      });

      if (!response.ok) {
        const resData = await response.json().catch(() => ({}));
        toast.error(resData.error || "결재 예약 실패");
        return false;
      }

      const resData = await response.json();
      toast.success(resData.message || "사전 결재 예약이 완료되었습니다. 내 차례가 오면 자동 승인됩니다.");
      return true;
    } catch (e) {
      toast.error("결재 예약 실패");
      return false;
    }
  };

  const approvePO = async (po: PurchaseOrder) => {
    if (!appUser?.company_code) return false;
    try {
      const response = await apiFetch('/api/scm/purchase-orders/approve', {
        method: 'POST',
        body: JSON.stringify({ poId: po.id, action: 'approve' })
      });

      if (!response.ok) {
        const resData = await response.json().catch(() => ({}));
        toast.error(resData.error || "결재 승인 실패");
        return false;
      }

      const resData = await response.json();
      toast.success(resData.message || "결재가 처리되었습니다.");
      return true;
    } catch (err) {
      console.error(err);
      toast.error("결재 승인 실패");
      return false;
    }
  };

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
