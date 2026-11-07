import { describe, expect, it } from 'vitest';
import { calculateAbcClassification } from '@/lib/analytics/abcEngine';
import { isExcludedSalesStatus, normalizeSalesOrder } from '@/lib/sales/salesAggregation';
import { EXCLUDED_SALES_ORDER_STATUSES, POSTGRES_SALES_ORDER_STATUSES } from './status';
import { getAbcAnalytics } from './abc';
import { HttpError } from '@/server/http/errors';

describe('Server Analytics Pure Logic & Parity Tests', () => {
  it('새 수주 상태 목록을 isExcludedSalesStatus에 통과시켜 제외 목록 생성', () => {
    expect(POSTGRES_SALES_ORDER_STATUSES).toEqual([
      'DRAFT',
      'APPROVED',
      'PARTIALLY_FULFILLED',
      'FULFILLED',
      'CANCELLED',
    ]);
    expect(EXCLUDED_SALES_ORDER_STATUSES).toEqual(['CANCELLED']);
    expect(isExcludedSalesStatus('CANCELLED')).toBe(true);
    expect(isExcludedSalesStatus('CANCELED')).toBe(true);
    expect(isExcludedSalesStatus('REJECTED')).toBe(true);
    expect(isExcludedSalesStatus('APPROVED')).toBe(false);
  });

  it('ABC 엔진 경계에서 Number.MAX_SAFE_INTEGER 초과 시 HttpError(400) 거절 가드 동작', async () => {
    const mockClient: any = {
      query: async () => ({
        rows: [
          {
            product_id: 'OVERFLOW_PROD',
            product_name: '초고가 품목',
            sales_amount: '9007199254740992', // MAX_SAFE_INTEGER + 1
            total_qty: 1,
          },
        ],
      }),
    };

    await expect(getAbcAnalytics(mockClient, 'company-test', '90')).rejects.toThrow(HttpError);
    try {
      await getAbcAnalytics(mockClient, 'company-test', '90');
    } catch (err: any) {
      expect(err).toBeInstanceOf(HttpError);
      expect(err.status).toBe(400);
      expect(err.code).toBe('INTEGER_OVERFLOW');
    }
  });

  it('옛 isExcludedSalesStatus 및 normalizeSalesOrder 규칙 검증', () => {
    const norm = normalizeSalesOrder({
      client_name: '테스트고객',
      amount: '125000',
      status: 'APPROVED',
    });
    expect(norm.isEligible).toBe(true);
    expect(norm.clientName).toBe('테스트고객');
    expect(norm.amount).toBe(125000);

    const normCancelled = normalizeSalesOrder({
      client_name: '취소고객',
      amount: '50000',
      status: 'CANCELLED',
    });
    expect(normCancelled.isEligible).toBe(false);
  });

  it('calculateAbcClassification 빈 배열 및 정상 분류', () => {
    expect(calculateAbcClassification([])).toEqual([]);
    const res = calculateAbcClassification([
      { product_id: 'PA', product_name: 'A', sales_amount: 80, cost_amount: 0, margin_amount: 80, margin_rate: 100 },
      { product_id: 'PB', product_name: 'B', sales_amount: 15, cost_amount: 0, margin_amount: 15, margin_rate: 100 },
      { product_id: 'PC', product_name: 'C', sales_amount: 5, cost_amount: 0, margin_amount: 5, margin_rate: 100 },
    ]);
    expect(res.map((r) => r.abc_class)).toEqual(['A', 'B', 'C']);
  });
});
