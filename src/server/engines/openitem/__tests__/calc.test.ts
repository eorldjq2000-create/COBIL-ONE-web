import { describe, expect, it } from 'vitest';
import { calculateItem, decimalUnits, formatDecimal, remainingAmount, MAX_KRW } from '../calc';
import { calculateAllocation } from '../calcAllocation';

const line = {
  base_debit_amount: '100000', base_credit_amount: '0',
  transaction_currency: 'KRW', transaction_amount: null,
  exchange_rate: null, exchange_rate_source: null, exchange_rate_date: null,
};
const item = {
  id: 'debit', party_id: 'party', account_id: 'account', branch_id: null,
  ledger_side: 'AR' as const, transaction_currency: 'KRW', original_amount_krw: '100000',
  original_amount_foreign: null, exchange_rate: null, allocated_krw: '0', allocated_foreign: '0',
  status: 'OPEN',
};

describe('openitem exact money calculations', () => {
  it('handles the bigint maximum without Number conversion', () => {
    expect(calculateItem({ ...line, base_debit_amount: MAX_KRW.toString() }, 'ROUND').krw).toBe(MAX_KRW);
    expect(remainingAmount(-MAX_KRW, MAX_KRW)).toBe(BigInt(0));
    expect(() => calculateItem({ ...line, base_debit_amount: (MAX_KRW + BigInt(1)).toString() }, 'ROUND')).toThrow();
  });

  it.each(['0', '-1'])('rejects invalid journal amounts %s', amount => {
    expect(() => calculateItem({ ...line, base_debit_amount: amount }, 'ROUND')).toThrow();
  });

  it('preserves foreign snapshots and rounds half won exactly', () => {
    const fx = { ...line, base_debit_amount: '1', transaction_currency: 'USD',
      transaction_amount: '0.0005', exchange_rate: '1000.0000000000',
      exchange_rate_source: 'TEST', exchange_rate_date: '2026-11-07' };
    expect(calculateItem(fx, 'ROUND')).toMatchObject({ krw: BigInt(1), foreign: '0.0005' });
    expect(() => calculateItem({ ...fx, base_debit_amount: '2' }, 'ROUND')).toThrow();
    expect(() => calculateItem({ ...fx, exchange_rate_source: null }, 'ROUND')).toThrow();
    expect(() => calculateItem({ ...fx, exchange_rate: null }, 'ROUND')).toThrow();
  });

  it.each(['', ' ', '1e3', '0.00001', '10000000000000000', '-1'])('rejects invalid positive decimals %s', value => {
    expect(() => decimalUnits(value)).toThrow();
  });

  it('retains all four foreign decimal places', () => {
    expect(formatDecimal(decimalUnits('9999999999999999.9999'))).toBe('9999999999999999.9999');
  });

  it('rejects cumulative over-allocation and settled rows', () => {
    const credit = { ...item, id: 'credit', original_amount_krw: '-100000' };
    expect(calculateAllocation(item, credit, '40000')).toMatchObject({ amountKrw: BigInt(40000) });
    expect(() => calculateAllocation({ ...item, allocated_krw: '60001' }, credit, '40000')).toThrow();
    expect(() => calculateAllocation({ ...item, status: 'SETTLED' }, credit, '1')).toThrow();
    expect(() => calculateAllocation(item, credit, '0')).toThrow();
  });

  it('rejects different party, account, branch, currency, side and snapshot rates', () => {
    const credit = { ...item, id: 'credit', original_amount_krw: '-100000' };
    for (const change of [{ party_id: 'other' }, { account_id: 'other' }, { branch_id: 'other' },
      { transaction_currency: 'USD' }, { ledger_side: 'AP' as const }, { exchange_rate: '2' }]) {
      expect(() => calculateAllocation(item, { ...credit, ...change }, '1')).toThrow();
    }
  });
});
