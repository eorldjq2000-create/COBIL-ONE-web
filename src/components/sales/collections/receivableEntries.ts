// 범용 목록 /api/v2/r/sales-orders 행(listColumns: document_no·order_date·total_amount_krw,
// src/server/resources/domains/sales_purchase_sales_orders.ts)을 거래처 미수 원장 항목으로 바꾼다.
export function toReceivableEntries(rows: Array<Record<string, any>>) {
  return rows.map((r) => {
    const amount = Number(r.total_amount_krw ?? 0);
    return {
      occurred_at: String(r.order_date || ''),
      type: 'SALE' as const,
      amount,
      ref_type: 'SALES_ORDER',
      ref_id: String(r.document_no || r.id),
      balance: amount,
    };
  });
}
