import type { PoolClient } from 'pg';
import { EXCLUDED_SALES_ORDER_STATUSES } from './status';
import type { ProductsResponse, ProductAnalyticsItem } from './types';

export async function getProductAnalytics(
  client: PoolClient,
  companyId: string,
  daysParam?: string | null,
  branchId?: string | null
): Promise<ProductsResponse> {
  const parsedDays = parseInt(daysParam || '90', 10);
  const days = isNaN(parsedDays) || parsedDays <= 0 ? 90 : parsedDays;
  const sinceUtc = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const res = await client.query(
    `SELECT
       sol.item_id AS product_id,
       coalesce(i.name, i.sku, '미등록 품목') AS product_name,
       coalesce(sum(sol.supply_amount_krw + sol.tax_amount_krw), 0)::text AS sales_amount,
       coalesce(sum(sol.quantity), 0)::float AS total_qty
     FROM app.sales_order_line sol
     JOIN app.sales_order so ON so.id = sol.sales_order_id
     LEFT JOIN app.item i ON i.id = sol.item_id
     WHERE so.company_id = $1
       AND ($4::uuid IS NULL OR so.branch_id = $4::uuid)
       AND so.cancelled_at IS NULL
       AND sol.cancelled_at IS NULL
       AND NOT (so.status = ANY($3::text[]))
       AND so.created_at >= $2
     GROUP BY sol.item_id, i.name, i.sku
     ORDER BY sum(sol.supply_amount_krw + sol.tax_amount_krw) DESC`,
    [companyId, sinceUtc, EXCLUDED_SALES_ORDER_STATUSES, branchId ?? null]
  );

  const products: ProductAnalyticsItem[] = res.rows.map((r) => ({
    product_id: r.product_id,
    product_name: r.product_name,
    sales_amount: r.sales_amount,
    total_qty: Number(r.total_qty),
  }));

  return { products };
}
