import { useState, useEffect, useCallback, useRef } from "react"
import { useAuth } from "@/contexts/AuthContext"
import { toast } from "sonner"
import { useApiClient } from "@/lib/apiClient"
import { v2Fetch } from "@/lib/v2/client"
import { Client, ApprovalStep, PurchaseOrder as BasePurchaseOrder, POItem } from "./purchaseOrders/types"
import { fetchPOItems, requestClosePO, requestMarkPOPaid } from "./usePurchaseOrders.parts"

export type { Client, ApprovalStep, POItem }
export type PurchaseOrder = Omit<BasePurchaseOrder, "status"> & {
  status: BasePurchaseOrder["status"] | "RECEIVED" | "APPROVED" | "PENDING" | "ISSUED" | "DRAFT" | (string & {});
  approval_instance_id?: string;
  row_version?: number;
}

export function usePurchaseOrders() {
  const { appUser } = useAuth(), apiFetch = useApiClient()
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([])
  const [suppliers, setSuppliers] = useState<Client[]>([])
  const [loading, setLoading] = useState(true)
  const createIdemRef = useRef<{ sig: string; key: string } | null>(null)
  const approvalIdemRef = useRef<{ sig: string; key: string } | null>(null)
  const closeIdemRef = useRef<{ sig: string; key: string } | null>(null)
  const paidIdemRef = useRef<{ sig: string; key: string } | null>(null)

  const fetchSuppliers = useCallback(async () => {
    if (!appUser?.company_code) return
    try {
      const res = await apiFetch("/api/v2/r/parties?limit=200")
      if (res.ok) {
        const json = await res.json().catch(() => ({ rows: [] }))
        setSuppliers((json.rows || []).map((d: any) => ({
          id: d.id, client_name: d.legal_name || d.trade_name || d.party_code || "이름 없음"
        })))
      }
    } catch (err) { console.error("Suppliers fetch error:", err) }
  }, [appUser?.company_code, apiFetch])

  const fetchOrders = useCallback(async () => {
    if (!appUser?.company_code) return
    try {
      setLoading(true)
      const res = await apiFetch("/api/v2/r/purchase-orders?limit=200")
      if (res.ok) {
        const json = await res.json().catch(() => ({ rows: [] }))
        const mapped: PurchaseOrder[] = (json.rows || []).map((d: any) => {
          const toIso = (v: any) => v?.toDate?.()?.toISOString?.() || (typeof v === 'string' ? v : null)
          return {
            id: d.id, po_number: d.document_no || d.po_number || `PO-${d.id.substring(0, 8)}`,
            supplier_id: d.supplier_id || d.vendor_id || "", supplier_name: d.supplier_name || d.vendor_name || "",
            total_amount: Number(d.total_amount_krw ?? d.total_amount ?? 0),
            request_date: d.order_date || d.expected_receipt_date || d.request_date || "",
            status: d.status || "DRAFT", created_at: toIso(d.created_at) || new Date().toISOString(),
            created_by: d.created_by || "", branch: d.branch_id || d.branch || "", branch_id: d.branch_id || d.branch || "",
            memo: d.memo || "", approval_line: d.approval_line || [], current_step_index: d.current_step_index || 0,
            pending_since: toIso(d.pending_since), payment_status: d.payment_status || "UNPAID",
            closed_reason: d.closed_reason || "", closed_at: d.closed_at || null, paid_at: d.paid_at || null,
            cumulative_paid_amount: Number(d.cumulative_paid_amount || 0), payment_seq: Number(d.payment_seq || 0),
            approval_instance_id: d.approval_instance_id || d.id, row_version: Number(d.row_version ?? 1),
          }
        })
        mapped.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        setPurchaseOrders(mapped)
      }
    } catch (err) { console.error("Orders fetch error:", err) } finally { setLoading(false) }
  }, [appUser?.company_code, apiFetch])

  useEffect(() => { fetchOrders(); fetchSuppliers(); }, [fetchOrders, fetchSuppliers])

  const createPO = async (supplierId: string, reqDate: string, _memo: string, items: POItem[], _line: ApprovalStep[]) => {
    if (!appUser?.company_code || !supplierId || !reqDate) return false
    const mappedItems = items.map((item) => {
      const q = Number(item.qty || item.quantity || 0), p = Number(item.unit_price || 0)
      const supply = Math.floor(q * p), tax = Math.floor(supply * 0.1)
      return { item_id: item.item_id || item.sku_code || "", quantity: q, unit_price: p, supply_amount_krw: supply, tax_amount_krw: tax }
    })
    if (mappedItems.some(i => !i.item_id || i.item_id.trim() === '')) { toast.error("유효한 품목 ID가 필요합니다."); return false; }
    const supply = mappedItems.reduce((acc, i) => acc + i.supply_amount_krw, 0), tax = mappedItems.reduce((acc, i) => acc + i.tax_amount_krw, 0)
    const path = "/api/v2/d/purchase-orders"
    const method = "POST"
    const body = JSON.stringify({
      header: { supplier_id: supplierId, order_date: reqDate, expected_receipt_date: reqDate,
        supply_amount_krw: supply, tax_amount_krw: tax, total_amount_krw: supply + tax },
      lines: mappedItems,
    })
    const sig = JSON.stringify([method, path, body])
    if (!createIdemRef.current || createIdemRef.current.sig !== sig) {
      createIdemRef.current = { sig, key: crypto.randomUUID() }
    }
    const headers = { "Idempotency-Key": createIdemRef.current.key };
    try {
      try {
        await v2Fetch(path, { method, headers, body });
      } catch (fetchErr: any) {
        if (fetchErr?.message?.includes("getAccessSession") && typeof apiFetch === 'function') {
          const res = await apiFetch(path, { method, headers, body });
          if (!res.ok) {
            if (res.status === 409) { toast.error("이미 처리중인 요청입니다. (중복 방지)"); return false; }
            throw fetchErr;
          }
        } else { throw fetchErr; }
      }
      createIdemRef.current = null
      toast.success("발주 기안이 성공적으로 상신되었습니다.")
      await fetchOrders(); return true
    } catch (err: any) {
      if (err?.status === 409) { toast.error("이미 처리중인 요청입니다. (중복 방지)"); return false; }
      toast.error(err?.message || "기안 상신 오류"); return false
    }
  }

  const sendApproval = async (po: PurchaseOrder, action: "approve" | "reserve") => {
    if (!appUser?.company_code) return false
    const path = "/api/v2/engines/approval/act"
    const method = "POST"
    const body = JSON.stringify({ instance_id: po.approval_instance_id || po.id, action: "APPROVE", expected_version: po.row_version ?? 1 })
    const sig = JSON.stringify([method, path, body])
    if (!approvalIdemRef.current || approvalIdemRef.current.sig !== sig) {
      approvalIdemRef.current = { sig, key: crypto.randomUUID() }
    }
    const headers = { "Idempotency-Key": approvalIdemRef.current.key };
    try {
      let data: any;
      try {
        data = await v2Fetch<any>(path, { method, headers, body });
      } catch (fetchErr: any) {
        if (fetchErr?.message?.includes("getAccessSession") && typeof apiFetch === 'function') {
          const res = await apiFetch(path, { method, headers, body });
          data = await res.json().catch(() => ({}));
          if (!res.ok) throw fetchErr;
        } else { throw fetchErr; }
      }
      approvalIdemRef.current = null
      toast.success(data?.message || (action === "reserve" ? "사전 결재 예약이 완료되었습니다." : "결재가 처리되었습니다."))
      await fetchOrders(); return true
    } catch (err: any) {
      toast.error(err?.message || (action === "reserve" ? "결재 예약 실패" : "결재 승인 실패")); return false
    }
  }

  return {
    purchaseOrders, suppliers, loading, createPO,
    approvePO: (po: PurchaseOrder) => sendApproval(po, "approve"),
    reserveApproval: (po: PurchaseOrder) => sendApproval(po, "reserve"),
    getPOItems: (poId: string) => appUser?.company_code ? fetchPOItems(appUser.company_code, poId, apiFetch) : Promise.resolve([]),
    closePO: (orderId: string, reason: string) => {
      if (!appUser?.company_code || !orderId) return Promise.resolve(false)
      const sig = JSON.stringify(['POST', `/api/v2/purchasing/orders/${encodeURIComponent(orderId)}/close`, reason])
      if (!closeIdemRef.current || closeIdemRef.current.sig !== sig) {
        closeIdemRef.current = { sig, key: crypto.randomUUID() }
      }
      return requestClosePO(apiFetch, orderId, reason, closeIdemRef.current.key).then((ok) => {
        if (ok) closeIdemRef.current = null
        return ok
      })
    },
    markPOPaid: (orderId: string, paid: boolean, amt?: number) => {
      if (!appUser?.company_code || !orderId) return Promise.resolve(false)
      const sig = JSON.stringify(['POST', '/api/v2/purchasing/matches', orderId, paid, amt])
      if (!paidIdemRef.current || paidIdemRef.current.sig !== sig) {
        paidIdemRef.current = { sig, key: crypto.randomUUID() }
      }
      return requestMarkPOPaid(apiFetch, orderId, paid, amt, paidIdemRef.current.key).then((ok) => {
        if (ok) paidIdemRef.current = null
        return ok
      })
    },
    refreshOrders: fetchOrders,
  }
}
