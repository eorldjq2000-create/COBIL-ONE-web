import type { Client } from 'pg';
import { calculateAbcClassification, type ProductSalesMargin } from '../../../src/lib/analytics/abcEngine';
import { isExcludedSalesStatus, normalizeSalesOrder } from '../../../src/lib/sales/salesAggregation';

export async function legacyAbcFromSeed(db: Client, companyId: string, days: number) {
  const since = Date.now() - days * 24 * 60 * 60 * 1000;
  // SQL에서 집계·상태·기간 필터를 적용하지 않고 옛 경로처럼 원본 행을 처리한다.
  const { rows } = await db.query(
    `SELECT so.status, so.cancelled_at, so.created_at,
            sol.item_id, coalesce(i.name, i.sku, '미등록 품목') AS item_name,
            sol.supply_amount_krw, sol.tax_amount_krw, sol.cancelled_at AS line_cancelled_at
     FROM app.sales_order so
     JOIN app.sales_order_line sol ON sol.sales_order_id = so.id
     LEFT JOIN app.item i ON i.id = sol.item_id
     WHERE so.company_id = $1`,
    [companyId]
  );

  const items = new Map<string, { name: string; sales: number }>();
  for (const row of rows) {
    if (row.cancelled_at || row.line_cancelled_at || new Date(row.created_at).getTime() < since) continue;
    const normalized = normalizeSalesOrder({
      status: row.status,
      total_amount: Number(row.supply_amount_krw) + Number(row.tax_amount_krw),
    });
    if (isExcludedSalesStatus(normalized.rawStatus)) continue;
    const item = items.get(row.item_id) ?? { name: row.item_name, sales: 0 };
    item.sales += normalized.amount;
    items.set(row.item_id, item);
  }

  const margins: ProductSalesMargin[] = [...items].map(([id, item]) => ({
    product_id: id,
    product_name: item.name,
    sales_amount: item.sales,
    cost_amount: 0,
    margin_amount: item.sales,
    margin_rate: 100,
  }));
  return calculateAbcClassification(margins).map((item) => ({
    ...item,
    sales_amount: String(item.sales_amount),
  }));
}
