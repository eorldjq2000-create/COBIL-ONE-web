import { toast } from "sonner";
import type { POItem } from "./purchaseOrders/types";

export async function fetchPOItems(
  company_code: string,
  poId: string,
  apiFetch?: any
): Promise<POItem[]> {
  try {
    const fetcher = apiFetch || fetch;
    const url = `/api/v2/r/purchase-order-lines?purchase_order_id=${encodeURIComponent(poId)}`;
    const res = await fetcher(url, {
      method: "GET",
      headers: { "x-company-id": company_code },
    });
    if (!res.ok) return [];
    const data = await res.json().catch(() => ({ rows: [] }));
    const rows = data.rows || [];
    return rows.map((item: any) => ({
      ...item,
      item_id: item.item_id || item.id,
      item_name: item.item_name || item.name || "품목",
      sku_code: item.sku_code || item.item_id || "",
      qty: Number(item.quantity ?? item.qty ?? 0),
      unit_price: Number(item.unit_price ?? 0),
      received_qty: Number(item.received_qty ?? item.received_quantity ?? 0),
    })) as POItem[];
  } catch {
    return [];
  }
}

export async function requestClosePO(
  apiFetch: any,
  orderId: string,
  reason: string
): Promise<boolean> {
  try {
    // P-S /api/v2/purchasing/orders/[id]/close 배포 대기 중: 미배포 시 cancel 엔드포인트 대체
    const res = await apiFetch(`/api/v2/purchasing/orders/${encodeURIComponent(orderId)}/close`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    });
    if (res.status === 404 || res.status === 405) {
      const cancelRes = await apiFetch(`/api/v2/purchasing/orders/${encodeURIComponent(orderId)}/cancel`, {
        method: "POST",
        body: JSON.stringify({ row_version: 1, reason }),
      });
      if (!cancelRes.ok) {
        toast.error("발주 마감 실패 (P-S close 엔드포인트 대기)");
        return false;
      }
      toast.success("발주가 취소/마감 처리되었습니다.");
      return true;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(data.error || data.message || "발주 마감 실패");
      return false;
    }
    toast.success("발주가 잔량 마감되었습니다.");
    return true;
  } catch {
    toast.error("발주 마감 처리 중 오류가 발생했습니다.");
    return false;
  }
}

export async function requestMarkPOPaid(
  apiFetch: any,
  orderId: string,
  paid: boolean,
  payment_amount?: number
): Promise<boolean> {
  try {
    const res = await apiFetch("/api/v2/purchasing/matches", {
      method: "POST",
      body: JSON.stringify({
        purchase_order_line_id: orderId,
        matched_quantity: 1,
        matched_amount_krw: payment_amount || 0,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(data.error || data.message || "지급 상태 변경 실패");
      return false;
    }
    if (data.alreadyPaid) toast.info("이미 지급 완료 처리된 발주입니다.");
    else toast.success(paid ? "지급 완료 처리되었습니다." : "지급 완료가 취소되었습니다.");
    return true;
  } catch {
    toast.error("지급 상태 변경 중 오류가 발생했습니다.");
    return false;
  }
}
