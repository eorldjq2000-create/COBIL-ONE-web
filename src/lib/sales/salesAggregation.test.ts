import { describe, expect, it } from 'vitest';
import { normalizeSalesOrder, isExcludedSalesStatus } from './salesAggregation';

describe('salesAggregation pure function', () => {
  it('1. client_name / total_amount 형식의 문서를 정확히 집계한다', () => {
    const doc = {
      client_name: '코빌물산',
      total_amount: 500000,
      status: 'APPROVED'
    };
    const result = normalizeSalesOrder(doc);
    expect(result.isEligible).toBe(true);
    expect(result.clientName).toBe('코빌물산');
    expect(result.amount).toBe(500000);
  });

  it('2. client / amount 형식의 문서를 정확히 집계한다', () => {
    const doc = {
      client: '삼양화학',
      amount: 150000,
      status: 'PENDING'
    };
    const result = normalizeSalesOrder(doc);
    expect(result.isEligible).toBe(true);
    expect(result.clientName).toBe('삼양화학');
    expect(result.amount).toBe(150000);
  });

  it('3. CANCELLED, CANCELED, REJECTED 상태는 집계에서 제외한다', () => {
    const statuses = ['CANCELLED', 'cancelled', 'CANCELED', 'canceled', 'REJECTED', 'rejected'];
    for (const status of statuses) {
      expect(isExcludedSalesStatus(status)).toBe(true);
      const res = normalizeSalesOrder({ client_name: '테스트', total_amount: 1000, status });
      expect(res.isEligible).toBe(false);
    }

    const validStatuses = ['PENDING', 'APPROVED', 'WAITING_SHIPMENT', 'WAITING_PURCHASE', undefined];
    for (const status of validStatuses) {
      expect(isExcludedSalesStatus(status)).toBe(false);
      const res = normalizeSalesOrder({ client_name: '테스트', total_amount: 1000, status });
      expect(res.isEligible).toBe(true);
    }
  });

  it('4. 금액 문자열 "1000"을 숫자 1000으로 파싱한다', () => {
    const doc = {
      client: '문자열거래처',
      amount: '1000',
      status: 'APPROVED'
    };
    const result = normalizeSalesOrder(doc);
    expect(result.isEligible).toBe(true);
    expect(result.amount).toBe(1000);
    expect(typeof result.amount).toBe('number');
  });

  it('5. type 필드 조건과 무관하게(SALE 표시 없는 경로 포함) 집계된다', () => {
    const withoutType = {
      client_name: '견적전환고객',
      total_amount: 250000,
      status: 'PENDING'
    };
    const result = normalizeSalesOrder(withoutType);
    expect(result.isEligible).toBe(true);
    expect(result.amount).toBe(250000);
  });
});
