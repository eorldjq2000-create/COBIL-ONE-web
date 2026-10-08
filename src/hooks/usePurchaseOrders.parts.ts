import { collection, doc, getDoc, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { toast } from "sonner";
import type { POItem } from "./purchaseOrders/types";

export async function fetchPOItems(company_code: string, poId: string): Promise<POItem[]> {
  try {
    const snap = await getDocs(
      collection(db, "Companies", company_code, "PurchaseOrders", poId, "Items")
    );
    if (!snap.empty) {
      return snap.docs.map((d) => {
        const item = d.data();
        return {
          ...item,
          item_id: item.item_id || d.id,
          qty: Number(item.quantity ?? item.qty ?? 0),
          received_qty: Number(item.received_qty ?? 0),
        } as POItem;
      });
    }
    const poDoc = await getDoc(
      doc(db, "Companies", company_code, "PurchaseOrders", poId)
    );
    if (poDoc.exists() && Array.isArray(poDoc.data().items)) {
      return poDoc.data().items.map((it: any) => ({
        ...it,
        qty: Number(it.quantity ?? it.qty ?? 0),
        received_qty: Number(it.received_qty ?? 0),
      })) as POItem[];
    }
    return [];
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
    const res = await apiFetch("/api/scm", {
      method: "POST",
      body: JSON.stringify({
        action: "CLOSE_PO",
        payload: { order_id: orderId, reason },
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(data.error || "발주 마감 실패");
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
    const payload: Record<string, any> = { order_id: orderId, paid };
    if (typeof payment_amount === "number") payload.payment_amount = payment_amount;
    const res = await apiFetch("/api/scm", {
      method: "POST",
      body: JSON.stringify({ action: "MARK_PO_PAID", payload }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(data.error || "지급 상태 변경 실패");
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
