import { collection, doc, getDoc, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { toast } from "sonner";
import type { OrderItem } from "./sales-orders/salesOrderTypes";

export async function fetchOrderItems(company_code: string, orderId: string): Promise<OrderItem[]> {
  try {
    const orderRef = doc(db, "Companies", company_code, "SalesOrders", orderId);
    const orderSnap = await getDoc(orderRef);
    if (orderSnap.exists()) {
      const orderData = orderSnap.data();
      if (Array.isArray(orderData?.items) && orderData.items.length > 0) {
        return orderData.items.map((it: Record<string, unknown>) => ({
          item_name: String(it.item_name || ""),
          qty: Number(it.quantity ?? it.qty) || 0,
          unit_price: Number(it.price ?? it.unit_price) || 0,
          item_id: (it.item_id as string | null) ?? null,
        })) as OrderItem[];
      }
    }
    const snap = await getDocs(
      collection(db, "Companies", company_code, "SalesOrders", orderId, "Items")
    );
    return snap.docs.map(d => d.data() as OrderItem);
  } catch (err) {
    console.error(err);
    toast.error("수주서 상세 품목 로드 실패");
    return [];
  }
}
