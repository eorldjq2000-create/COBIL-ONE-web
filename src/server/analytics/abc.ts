import type { PoolClient } from 'pg';
import { calculateAbcClassification, type ProductSalesMargin } from '@/lib/analytics/abcEngine';
import { HttpError } from '@/server/http/errors';
import { getProductAnalytics } from './products';
import type { AbcResponse, AbcAnalyticsItem } from './types';

// 취소·반려 수주 제외 규칙 대응표:
// 옛 Firestore 상태: 'CANCELLED', 'CANCELED', 'REJECTED' (EXCLUDED_SALES_STATUSES)
// 새 Postgres sales_order.status: 'DRAFT', 'APPROVED', 'PARTIALLY_FULFILLED', 'FULFILLED', 'CANCELLED'
// 대응: 'CANCELLED' -> 제외, 나머지 ('DRAFT', 'APPROVED', 'PARTIALLY_FULFILLED', 'FULFILLED') -> 포함
// 또한 cancelled_at IS NOT NULL 인 경우도 제외.

export async function getAbcAnalytics(
  client: PoolClient,
  companyId: string,
  daysParam?: string | null
): Promise<AbcResponse> {
  const { products } = await getProductAnalytics(client, companyId, daysParam);

  const maxSafeBigInt = BigInt(Number.MAX_SAFE_INTEGER);

  // 1. 합계·정렬 등 그 앞의 계산은 bigint 로 수행
  const sorted = [...products].sort((a, b) => {
    const diff = BigInt(b.sales_amount) - BigInt(a.sales_amount);
    return diff > BigInt(0) ? 1 : diff < BigInt(0) ? -1 : 0;
  });

  const totalSalesBigInt = sorted.reduce((acc, p) => acc + BigInt(p.sales_amount), BigInt(0));
  if (totalSalesBigInt > maxSafeBigInt) {
    throw new HttpError(400, 'INTEGER_OVERFLOW', '총 매출액이 Number.MAX_SAFE_INTEGER를 초과했습니다.');
  }

  // 2. 옛 calculateAbcClassification 경계 한 곳에서만 number 로 변환하며 가드 검사
  const productMargins: ProductSalesMargin[] = sorted.map((p) => {
    const bigAmt = BigInt(p.sales_amount);
    if (bigAmt > maxSafeBigInt) {
      throw new HttpError(400, 'INTEGER_OVERFLOW', '품목 매출액이 Number.MAX_SAFE_INTEGER를 초과했습니다.');
    }
    const salesAmt = Number(bigAmt);
    return {
      product_id: p.product_id,
      product_name: p.product_name,
      sales_amount: salesAmt,
      cost_amount: 0,
      margin_amount: salesAmt,
      margin_rate: 100,
    };
  });

  const classified = calculateAbcClassification(productMargins);

  const items: AbcAnalyticsItem[] = classified.map((r) => ({
    product_id: r.product_id,
    product_name: r.product_name,
    sales_amount: String(r.sales_amount),
    margin_rate: r.margin_rate,
    cumulative_sales_ratio: r.cumulative_sales_ratio,
    abc_class: r.abc_class,
  }));

  return {
    items,
    data: items,
  };
}
