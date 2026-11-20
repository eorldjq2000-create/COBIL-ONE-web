import type { PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { getAbcAnalytics } from './abc';

function productClient(amounts: string[]): PoolClient {
  return {
    query: vi.fn().mockResolvedValue({
      rows: amounts.map((sales_amount, index) => ({
        product_id: `product-${index}`,
        product_name: `품목 ${index}`,
        sales_amount,
        total_qty: 1,
      })),
    }),
  } as unknown as PoolClient;
}

describe('ABC 금액 정밀도 경계', () => {
  it('Number.MAX_SAFE_INTEGER 금액을 반올림 없이 문자열로 응답', async () => {
    const result = await getAbcAnalytics(productClient(['9007199254740991']), 'company');
    expect(result.items).toEqual([{
      product_id: 'product-0',
      product_name: '품목 0',
      sales_amount: '9007199254740991',
      margin_rate: 100,
      cumulative_sales_ratio: 100,
      abc_class: 'A', // PGR144 BC 방식: 앞 누적 0% 라 품목 1개는 A
    }]);
  });

  it('각 품목은 안전해도 매출 합계가 안전 정수 범위를 넘으면 400 거절', async () => {
    const client = productClient(['4503599627370496', '4503599627370496']);
    await expect(getAbcAnalytics(client, 'company')).rejects.toMatchObject({
      status: 400,
      code: 'INTEGER_OVERFLOW',
    });
  });

  it('안전 정수 상한의 합계와 금액 내림차순을 정확하게 보존', async () => {
    const client = productClient(['1', '9007199254740990']);
    const result = await getAbcAnalytics(client, 'company');
    expect(result.items.map(({ product_id, sales_amount }) => ({ product_id, sales_amount })))
      .toEqual([
        { product_id: 'product-1', sales_amount: '9007199254740990' },
        { product_id: 'product-0', sales_amount: '1' },
      ]);
  });
});
