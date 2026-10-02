import { describe, it, expect } from 'vitest';
import { buildVatLedger, getDefaultQuarterRange, RawVatInvoice } from './vatLedgerRows';

describe('buildVatLedger', () => {
  it('다양한 날짜 형식(YYYY.MM.DD, YYYY/MM/DD, YYYYMMDD, Date)을 정규화하여 기간 내 항목만 필터링한다', () => {
    const invoices: RawVatInvoice[] = [
      { id: '1', date: '2026-05-01', type: '매출', client: 'A상사', supply_amount: 100000, tax_amount: 10000 },
      { id: '2', date: '2026.05.15', type: '매출', client: 'B기업', supply_amount: 200000, tax_amount: 20000 },
      { id: '3', date: '2026/06/10', type: '매입', client: 'C물산', supply_amount: 50000, tax_amount: 5000 },
      { id: '4', date: '20260630', type: '매입', client: 'D유통', supply_amount: 80000, tax_amount: 8000 },
      { id: '5', date: new Date('2026-04-30T23:59:59Z'), type: '매출', client: '이전자료' }, // KST: 2026-05-01
      { id: '6', date: '2026-04-29', type: '매출', client: '기간이전' },
      { id: '7', date: '2026-07-01', type: '매출', client: '기간이후' },
      { id: '8', date: 'invalid-date', type: '매출', client: '잘못된날짜' },
    ];

    const result = buildVatLedger(invoices, { from: '2026-05-01', to: '2026-06-30' });

    expect(result.sales.rows).toHaveLength(3); // 1, 2, 5
    expect(result.purchases.rows).toHaveLength(2); // 3, 4
    expect(result.sales.rows.map((r) => r.id)).toEqual(expect.arrayContaining(['1', '2', '5']));
  });

  it('기간 경계(from, to 포함) 및 합계(공급가액, 세액, 합계금액, 차감납부세액)를 정확히 계산한다', () => {
    const invoices: RawVatInvoice[] = [
      { id: 's1', date: '2026-01-01', type: '매출', client: '거래처1', supply_amount: 1000, tax_amount: 100 },
      { id: 's2', date: '2026-03-31', type: '매출', client: '거래처2', supply_amount: 2000, tax_amount: 200 },
      { id: 'p1', date: '2026-01-01', type: '매입', client: '매입처1', supply_amount: 500, tax_amount: 50 },
      { id: 'p2', date: '2026-03-31', type: '매입', client: '매입처2', supply_amount: 1500, tax_amount: 150 },
      { id: 'out-before', date: '2025-12-31', type: '매출', supply_amount: 9999 },
      { id: 'out-after', date: '2026-04-01', type: '매출', supply_amount: 9999 },
    ];

    const result = buildVatLedger(invoices, { from: '2026-01-01', to: '2026-03-31' });

    expect(result.sales.totals).toEqual({
      count: 2,
      supply_amount: 3000,
      tax_amount: 300,
      total_amount: 3300,
    });
    expect(result.purchases.totals).toEqual({
      count: 2,
      supply_amount: 2000,
      tax_amount: 200,
      total_amount: 2200,
    });
    expect(result.overallTotals).toEqual({
      salesTax: 300,
      purchasesTax: 200,
      netVatPayable: 100,
    });
  });

  it('ISSUE_PENDING 상태인 행은 국세청 미전송 플래그가 활성화된다', () => {
    const invoices: RawVatInvoice[] = [
      { id: 'i1', date: '2026-02-10', type: '매출', client: '수기발급처', status: 'ISSUE_PENDING', supply_amount: 100 },
      { id: 'i2', date: '2026-02-11', type: '매입', client: '정상매입처', status: 'SUCCESS', supply_amount: 200 },
    ];

    const result = buildVatLedger(invoices, { from: '2026-02-01', to: '2026-02-28' });

    expect(result.sales.rows[0].isPendingHometax).toBe(true);
    expect(result.sales.rows[0].statusText).toBe('국세청 미전송');
    expect(result.purchases.rows[0].isPendingHometax).toBe(false);
    expect(result.purchases.rows[0].statusText).toBe('완료');
  });
});

describe('getDefaultQuarterRange', () => {
  it('주어진 일자의 분기 시작일과 종료일을 정확히 반환한다', () => {
    expect(getDefaultQuarterRange('2026-02-15')).toEqual({ from: '2026-01-01', to: '2026-03-31' });
    expect(getDefaultQuarterRange('2026-05-01')).toEqual({ from: '2026-04-01', to: '2026-06-30' });
    expect(getDefaultQuarterRange('2026-08-20')).toEqual({ from: '2026-07-01', to: '2026-09-30' });
    expect(getDefaultQuarterRange('2026-10-03')).toEqual({ from: '2026-10-01', to: '2026-12-31' });
  });
});
