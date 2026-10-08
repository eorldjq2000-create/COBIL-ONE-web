import { useState, useEffect } from "react"
import { useAuth, RankWeight } from "@/contexts/AuthContext"
import { db } from "@/lib/firebase"
import { collection, query, where, getDocs, orderBy, limit } from "firebase/firestore"
import { toast } from "sonner"
import { useApiClient } from "@/lib/apiClient"
import { Client, ApprovalStep, PurchaseOrder as BasePurchaseOrder, POItem } from "./purchaseOrders/types"
import { isHqBranch } from "@/lib/branch/isHqBranch"
import { subscribeScoped, getClientBranchScope } from "@/lib/branch/clientScope"
import { fetchPOItems, requestClosePO, requestMarkPOPaid } from "./usePurchaseOrders.parts"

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

    const userRank = (appUser.rank as any) || '사원', userBranch = (appUser as any).branch_id || appUser.branch || ''
    const rankWeight = userRank in RankWeight ? (RankWeight as any)[userRank] : 10
    const isHQAdmin = appUser.role === 'master' || userRank === '대표' || rankWeight >= 100
      || (isHqBranch(userBranch) && (userRank === '이사' || rankWeight >= 90))

    const isScoped = getClientBranchScope() !== 'ALL';
    const qOrders = isScoped
      ? query(collection(db, "Companies", company_code, "PurchaseOrders"), orderBy("created_at", "desc"), limit(200))
      : (isHQAdmin
          ? query(collection(db, "Companies", company_code, "PurchaseOrders"), orderBy("created_at", "desc"), limit(200))
          : query(collection(db, "Companies", company_code, "PurchaseOrders"), where("branch_id", "==", userBranch), limit(200)))

    const unsubOrders = subscribeScoped(qOrders, (snapshot) => {
      const ordersData = snapshot.docs.map(d => {
        const data = d.data(), toIso = (v: any) => v?.toDate?.()?.toISOString?.() || (typeof v === 'string' ? v : null);
        return {
          id: d.id, po_number: data.po_number || `PO-${d.id.substring(0, 8)}`,
          supplier_id: data.supplier_id || data.vendor_id || "", supplier_name: data.supplier_name || data.vendor_name || "",
          total_amount: data.total_amount ?? 0, request_date: data.request_date || data.expected_date || "",
          status: data.status || "PENDING_APPROVAL", created_at: toIso(data.created_at) || new Date().toISOString(),
          created_by: data.created_by || "", branch: data.branch_id || data.branch || "", branch_id: data.branch_id || data.branch || "",
          memo: data.memo || "", approval_line: data.approval_line || [], current_step_index: data.current_step_index || 0,
          pending_since: toIso(data.pending_since), payment_status: data.payment_status || "UNPAID",
          closed_reason: data.closed_reason || "", closed_at: data.closed_at || null, paid_at: data.paid_at || null,
          cumulative_paid_amount: Number(data.cumulative_paid_amount || 0), payment_seq: Number(data.payment_seq || 0),
        };
      }) as PurchaseOrder[];

      // 클라이언트 정렬로 복합 인덱스 요구 차단
      ordersData.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())

      setPurchaseOrders(ordersData)
      setLoading(false)
    }, (err) => {
       console.error("Orders sync error:", err)
    }, { orderBy: "created_at", direction: "desc", limit: 200 })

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
    
    const mappedItems = items.map((item) => ({
      item_id: item.item_id || item.sku_code || "",
      item_name: item.item_name,
      quantity: item.qty,
      price: item.unit_price,
    }));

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
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || '기안 상신 오류');
      }
      
      toast.success("발주 기안이 성공적으로 상신되었습니다.")
      return true
    } catch (err: unknown) {
      console.error(err)
      const message = err instanceof Error ? err.message : '';
      toast.error(message || "기안 상신 오류")
      return false
    }
  }

  const sendApproval = async (po: PurchaseOrder, action: 'approve' | 'reserve') => {
    if (!appUser?.company_code) return false;
    try {
      const res = await apiFetch('/api/scm/purchase-orders/approve', {
        method: 'POST', body: JSON.stringify({ poId: po.id, action })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(data.error || (action === 'reserve' ? "결재 예약 실패" : "결재 승인 실패")); return false; }
      toast.success(data.message || (action === 'reserve' ? "사전 결재 예약이 완료되었습니다. 내 차례가 오면 자동 승인됩니다." : "결재가 처리되었습니다."));
      return true;
    } catch {
      toast.error(action === 'reserve' ? "결재 예약 실패" : "결재 승인 실패");
      return false;
    }
  };
  const reserveApproval = (po: PurchaseOrder) => sendApproval(po, 'reserve');
  const approvePO = (po: PurchaseOrder) => sendApproval(po, 'approve');

  const getPOItems = (poId: string) => {
    if (!appUser?.company_code) return Promise.resolve([]);
    return fetchPOItems(appUser.company_code, poId);
  };

  const closePO = (orderId: string, reason: string) => {
    if (!appUser?.company_code || !orderId) return Promise.resolve(false);
    return requestClosePO(apiFetch, orderId, reason);
  };

  const markPOPaid = (orderId: string, paid: boolean, payment_amount?: number) => {
    if (!appUser?.company_code || !orderId) return Promise.resolve(false);
    return requestMarkPOPaid(apiFetch, orderId, paid, payment_amount);
  };

  return { purchaseOrders, suppliers, loading, createPO, approvePO, reserveApproval, getPOItems, closePO, markPOPaid };
}
