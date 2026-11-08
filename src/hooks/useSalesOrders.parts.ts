import { v2List } from "@/lib/v2/client";
import { toast } from "sonner";
import type { OrderItem } from "./sales-orders/salesOrderTypes";

export async function fetchOrderItems(_company_code: string, orderId: string): Promise<OrderItem[]> {
  try {
    const res = await v2List<any>("sales-order-lines", {
      filters: { sales_order_id: orderId },
      limit: 100,
    });
    return (res.rows || []).map((row: any) => ({
      item_name: String(row.item_name || row.item?.name || ""),
      qty: Number(row.quantity ?? row.qty) || 0,
      unit_price: Number(row.unit_price ?? row.price) || 0,
      item_id: (row.item_id as string | null) ?? null,
    }));
  } catch (err) {
    console.error(err);
    toast.error("수주서 상세 품목 로드 실패");
    return [];
  }
}
