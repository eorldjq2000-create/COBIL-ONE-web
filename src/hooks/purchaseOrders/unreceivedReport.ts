export interface UnreceivedRow {
  po_number: string;
  supplier_name: string;
  request_date: string;
  item_name: string;
  sku_code: string;
  ordered: number;
  received: number;
  remaining: number;
}

export interface UnreceivedPOItemLike {
  item_id?: string;
  item_name?: string;
  sku_code?: string;
  qty?: number;
  quantity?: number;
  received_qty?: number;
  unit_price?: number;
}

export interface UnreceivedOrderLike {
  id: string;
  po_number: string;
  supplier_name: string;
  request_date: string;
  status: string;
  created_at?: string;
}

/**
 * 상태가 APPROVED·PENDING_INBOUND 인 발주의 품목 중 잔량(주문 - 입고) > 0 인 행 생성
 * 발주일(request_date) 오래된 순 정렬
 */
export function buildUnreceivedRows(
  orders: UnreceivedOrderLike[],
  itemsByOrderId: Record<string, UnreceivedPOItemLike[]> | Map<string, UnreceivedPOItemLike[]>
): UnreceivedRow[] {
  const targetOrders = orders.filter(
    (o) => o.status === "APPROVED" || o.status === "PENDING_INBOUND"
  );

  const sortedOrders = [...targetOrders].sort((a, b) => {
    const dateA = a.request_date || "";
    const dateB = b.request_date || "";
    if (dateA !== dateB) {
      return dateA.localeCompare(dateB);
    }
    return (a.po_number || "").localeCompare(b.po_number || "");
  });

  const rows: UnreceivedRow[] = [];

  for (const order of sortedOrders) {
    const rawItems = itemsByOrderId instanceof Map
      ? itemsByOrderId.get(order.id)
      : itemsByOrderId[order.id];

    if (!Array.isArray(rawItems)) continue;

    for (const item of rawItems) {
      const ordered = Number(item.qty ?? item.quantity ?? 0);
      const received = Number(item.received_qty ?? 0);
      const remaining = ordered - received;

      if (remaining > 0) {
        rows.push({
          po_number: order.po_number || "",
          supplier_name: order.supplier_name || "",
          request_date: order.request_date || "",
          item_name: item.item_name || "",
          sku_code: item.sku_code || "",
          ordered,
          received,
          remaining,
        });
      }
    }
  }

  return rows;
}
