export interface SalesOrderCopyDraftItem {
  item_id?: string | null;
  item_name: string;
  qty: number;
  unit_price: number;
}

export interface SalesOrderCopyDraft {
  clientId: string;
  memo: string;
  items: SalesOrderCopyDraftItem[];
}

export interface CopyOrderSource {
  client_id?: string;
  customer_id?: string;
  memo?: string | null;
  delivery_date?: string | null;
}

export interface CopyItemSource {
  item_id?: string | null;
  item_name?: string | null;
  qty?: number | null;
  quantity?: number | null;
  unit_price?: number | null;
  price?: number | null;
}

/**
 * 지난 주문과 품목 목록을 복사하여 새 주문용 드래프트 생성
 * - 납기일은 복사하지 않음 (빈 값 유지)
 * - 수량 0 이하 행 제외
 */
export function toCopyDraft(
  order: CopyOrderSource | null | undefined,
  items: CopyItemSource[] | null | undefined
): SalesOrderCopyDraft {
  const clientId = order?.client_id || order?.customer_id || "";
  const memo = order?.memo ? String(order.memo) : "";

  const validItems: SalesOrderCopyDraftItem[] = [];

  for (const item of items || []) {
    const rawQty = item.qty ?? item.quantity ?? 0;
    const qty = Number(rawQty) || 0;
    if (qty > 0) {
      const rawPrice = item.unit_price ?? item.price ?? 0;
      validItems.push({
        item_id: item.item_id ?? null,
        item_name: item.item_name ? String(item.item_name) : "",
        qty,
        unit_price: Number(rawPrice) || 0,
      });
    }
  }

  return {
    clientId,
    memo,
    items: validItems.length > 0 ? validItems : [{ item_id: null, item_name: "", qty: 1, unit_price: 0 }],
  };
}
