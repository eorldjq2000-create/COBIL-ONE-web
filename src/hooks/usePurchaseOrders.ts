import { useState, useEffect } from "react"
import { useAuth, RankWeight } from "@/contexts/AuthContext"
import { db } from "@/lib/firebase"
import { collection, query, where, getDocs, onSnapshot, orderBy, limit } from "firebase/firestore"
import { toast } from "sonner"
import { useApiClient } from "@/lib/apiClient"
import { Client, ApprovalStep, PurchaseOrder as BasePurchaseOrder, POItem } from "./purchaseOrders/types"
import { isHqBranch } from "@/lib/branch/isHqBranch"

export type { Client, ApprovalStep, POItem }
export type PurchaseOrder = Omit<BasePurchaseOrder, "status"> & {
  status: BasePurchaseOrder["status"] | "RECEIVED" | "APPROVED" | "PENDING" | (string & {});
}

export function usePurchaseOrders() {
  const { appUser } = useAuth()
  const apiFetch = useApiClient();
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([])
  const [suppliers, setSuppliers] = useState<Client[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!appUser?.company_code) return
    const company_code = appUser.company_code

    const userRank = (appUser.rank as any) || '사원'
    const userBranch = (appUser as any).branch_id || appUser.branch || ''
    const isBranchHQ = isHqBranch(userBranch)
    const rankWeight = userRank in RankWeight ? (RankWeight as any)[userRank] : 10
    const isMasterOrCEO = appUser.role === 'master' || userRank === '대표' || rankWeight >= 100
    const isHQDirectorOrAbove = isBranchHQ && (userRank === '이사' || userRank === '대표' || rankWeight >= 90)
    const isHQAdmin = isMasterOrCEO || isHQDirectorOrAbove

    const qOrders = isHQAdmin
      ? query(collection(db, "Companies", company_code, "PurchaseOrders"), orderBy("created_at", "desc"), limit(200))
      : query(collection(db, "Companies", company_code, "PurchaseOrders"), where("branch_id", "==", userBranch), limit(200))

    const unsubOrders = onSnapshot(qOrders, (snapshot) => {
      const ordersData = snapshot.docs.map(d => {
        const data = d.data()
        return {
          id: d.id,
          po_number: data.po_number || `PO-${d.id.substring(0, 8)}`,
          supplier_id: data.supplier_id || data.vendor_id || "",
          supplier_name: data.supplier_name || data.vendor_name || "",
          total_amount: data.total_amount ?? 0,
          request_date: data.request_date || data.expected_date || "",
          status: data.status || "PENDING_APPROVAL",
          created_at: data.created_at?.toDate?.()?.toISOString?.() || (typeof data.created_at === 'string' ? data.created_at : new Date().toISOString()),
          created_by: data.created_by || "",
          branch: data.branch_id || data.branch || "",
          branch_id: data.branch_id || data.branch || "",
          memo: data.memo || "",
          approval_line: data.approval_line || [],
          current_step_index: data.current_step_index || 0,
          pending_since: data.pending_since?.toDate?.()?.toISOString?.() || (typeof data.pending_since === 'string' ? data.pending_since : null)
        }
      }) as PurchaseOrder[]

      // 클라이언트 정렬로 복합 인덱스 요구 차단
      ordersData.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())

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
      const snap = await getDocs(query(collection(db, "Companies", appUser.company_code, "Clients"), limit(100)))
      setSuppliers(snap.docs.map(d => ({ id: d.id, client_name: d.data().client_name || "이름 없음" })))
    } catch (err) {
      console.error(err)
    }
  }

  const createPO = async (supplierId: string, requestDate: string, memo: string, items: POItem[], approvalLine: ApprovalStep[]) => {
    if (!appUser?.company_code || !supplierId || !requestDate) return false
    
    const supplier = suppliers.find(s => s.id === supplierId)
    
    const mappedItems = items.map((item) => {
      const realItemId = item.item_id || item.sku_code;
      return {
        item_id: realItemId || "",
        item_name: item.item_name,
        quantity: item.qty,
        price: item.unit_price
      };
    });

    if (mappedItems.some(i => !i.item_id || i.item_id.trim() === '')) {
      toast.error("유효한 품목 ID가 필요합니다.");
      return false;
    }

    try {
      const idempotency_key = crypto.randomUUID();

      const response = await apiFetch('/api/trade/purchase-orders', {
        method: 'POST',
        body: JSON.stringify({
          idempotency_key,
          vendor_id: supplierId,
          vendor_name: supplier?.client_name || "Unknown",
          branch_id: (appUser as any).branch_id || appUser.branch || '',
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
