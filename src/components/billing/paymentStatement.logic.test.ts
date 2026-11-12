import { describe, it, expect, vi } from 'vitest';
import {
  fetchAllPayments,
  isValidPeriod,
  selectStatementRows,
  summarizeStatement,
  StatementPayment,
} from './paymentStatement.logic';

describe('paymentStatement.logic', () => {
  it('L1 fetchAllPayments: 0->200, 200->200, 400->37 -> 437 rows, truncated false, called with [0, 200, 400]', async () => {
    const fetchPage = vi.fn().mockImplementation(async (offset: number) => {
      if (offset === 0) return Array.from({ length: 200 }, (_, i) => ({ id: `p-${i}` }));
      if (offset === 200) return Array.from({ length: 200 }, (_, i) => ({ id: `p-${200 + i}` }));
      if (offset === 400) return Array.from({ length: 37 }, (_, i) => ({ id: `p-${400 + i}` }));
      return [];
    });

    const result = await fetchAllPayments(fetchPage);
    expect(result.rows.length).toBe(437);
    expect(result.truncated).toBe(false);
    expect(fetchPage.mock.calls.map((c) => c[0])).toEqual([0, 200, 400]);
  });

  it('L2 10쪽이 모두 200행이면 rows 2000개, truncated true, fetchPage 호출 10번(11번째 호출 없음)', async () => {
    const fetchPage = vi.fn().mockImplementation(async (offset: number) => {
      return Array.from({ length: 200 }, (_, i) => ({ id: `p-${offset + i}` }));
    });

    const result = await fetchAllPayments(fetchPage);
    expect(result.rows.length).toBe(2000);
    expect(result.truncated).toBe(true);
    expect(fetchPage).toHaveBeenCalledTimes(10);
  });

  it('L3 첫 쪽이 0행이면 rows 0개, truncated false, 호출 1번', async () => {
    const fetchPage = vi.fn().mockResolvedValue([]);
    const result = await fetchAllPayments(fetchPage);
    expect(result.rows.length).toBe(0);
    expect(result.truncated).toBe(false);
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it('L4 KST 경계: paid_at 2026-01-31T15:00:00Z (KST 2026-02-01 00:00) 는 2026-01-01~2026-01-31 빠지고 2026-02-01~2026-02-28 들어감', () => {
    const row1: StatementPayment = { id: '1', status: 'PAID', paid_at: '2026-01-31T15:00:00Z' };
    const row2: StatementPayment = { id: '2', status: 'PAID', paid_at: '2026-01-31T14:59:59Z' };

    const jan = selectStatementRows([row1, row2], '2026-01-01', '2026-01-31');
    expect(jan.map((r) => r.id)).toEqual(['2']);

    const feb = selectStatementRows([row1, row2], '2026-02-01', '2026-02-28');
    expect(feb.map((r) => r.id)).toEqual(['1']);
  });

  it('L5 상태: FAILED·PENDING 은 빠지고 PAID·PARTIALLY_REFUNDED·REFUNDED 는 들어간다', () => {
    const rows: StatementPayment[] = [
      { id: '1', status: 'PAID', paid_at: '2026-03-01T00:00:00Z' },
      { id: '2', status: 'PARTIALLY_REFUNDED', paid_at: '2026-03-02T00:00:00Z' },
      { id: '3', status: 'REFUNDED', paid_at: '2026-03-03T00:00:00Z' },
      { id: '4', status: 'FAILED', paid_at: '2026-03-04T00:00:00Z' },
      { id: '5', status: 'PENDING', paid_at: '2026-03-05T00:00:00Z' },
    ];
    const filtered = selectStatementRows(rows, '2026-03-01', '2026-03-31');
    expect(filtered.map((r) => r.id)).toEqual(['1', '2', '3']);
  });

  it('L6 paid_at 이 null 이면 created_at 날짜로 거른다', () => {
    const rows: StatementPayment[] = [
      { id: '1', status: 'PAID', paid_at: null, created_at: '2026-04-10T00:00:00Z' },
      { id: '2', status: 'PAID', paid_at: null, created_at: '2026-05-10T00:00:00Z' },
    ];
    const apr = selectStatementRows(rows, '2026-04-01', '2026-04-30');
    expect(apr.map((r) => r.id)).toEqual(['1']);
  });

  it('L7 결과는 (paid_at ?? created_at) 오름차순', () => {
    const rows: StatementPayment[] = [
      { id: '3', status: 'PAID', paid_at: '2026-03-15T00:00:00Z' },
      { id: '1', status: 'PAID', paid_at: '2026-03-01T00:00:00Z' },
      { id: '2', status: 'PAID', paid_at: null, created_at: '2026-03-10T00:00:00Z' },
    ];
    const res = selectStatementRows(rows, '2026-03-01', '2026-03-31');
    expect(res.map((r) => r.id)).toEqual(['1', '2', '3']);
  });

  it('L8 summarizeStatement: PAID amount_krw 110000(문자열) + PARTIALLY_REFUNDED 55000 + REFUNDED 33000', () => {
    const rows: StatementPayment[] = [
      { id: '1', status: 'PAID', amount_krw: '110000' },
      { id: '2', status: 'PARTIALLY_REFUNDED', amount_krw: 55000 },
      { id: '3', status: 'REFUNDED', amount_krw: 33000 },
    ];
    const summary = summarizeStatement(rows);
    expect(summary).toEqual({
      count: 3,
      totalCount: 2,
      totalKrw: 165000,
      supplyKrw: 150000,
      vatKrw: 15000,
    });
  });

  it('L9 isValidPeriod: 날짜 형식 및 선후관계 검증', () => {
    expect(isValidPeriod('2026-01-01', '2026-12-31')).toBe(true);
    expect(isValidPeriod('2026-03-05', '2026-03-05')).toBe(true);
    expect(isValidPeriod('2026-02-01', '2026-01-31')).toBe(false);
    expect(isValidPeriod('2026-1-1', '2026-12-31')).toBe(false);
    expect(isValidPeriod('', '2026-12-31')).toBe(false);
  });
});
