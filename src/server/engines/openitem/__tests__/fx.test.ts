import { describe, expect, it } from 'vitest';
import { calculateItem, MAX_KRW } from '../calc';
import { calculateAllocation } from '../calcAllocation';

const line = {
  base_debit_amount: '1', base_credit_amount: '0', transaction_currency: 'USD',
  transaction_amount: '0.0005', exchange_rate: '1000.0000000000',
  exchange_rate_source: 'TEST', exchange_rate_date: '2026-11-07',
};
const debit = {
  id: 'debit', party_id: 'party', account_id: 'account', branch_id: null,
  ledger_side: 'AR' as const, transaction_currency: 'USD', original_amount_krw: '2',
  original_amount_foreign: '0.0015', exchange_rate: '1000', allocated_krw: '0', allocated_foreign: '0',
  status: 'OPEN', fx_rounding: 'ROUND' as const,
};

describe('openitem foreign rounding and overflow errors', () => {
  it('uses ROUND and CEIL at a half won, and FLOOR below the next won', () => {
    expect(calculateItem(line, 'ROUND').krw).toBe(BigInt(1));
    expect(calculateItem(line, 'CEIL').krw).toBe(BigInt(1));
    expect(calculateItem({ ...line, base_debit_amount: '1', transaction_amount: '0.0019' }, 'FLOOR').krw).toBe(BigInt(1));
  });

  it('rejects conversion overflow as a business conflict', () => {
    expect(() => calculateItem({ ...line, base_debit_amount: MAX_KRW.toString(),
      transaction_amount: '9999999999999999.9999', exchange_rate: '9999999999.9999999999' }, 'ROUND'))
      .toThrowError(expect.objectContaining({ status: 409 }));
  });

  it('settles fractional foreign amounts cumulatively and rejects mismatched residuals', () => {
    const credit = { ...debit, id: 'credit', original_amount_krw: '-2' };
    const first = calculateAllocation(debit, credit, '1', '0.0005');
    expect(first.debit.status).toBe('PARTIALLY_SETTLED');
    expect(first.debit.allocatedForeign).toBe(BigInt(5));
    const partial = { ...debit, allocated_krw: '1', allocated_foreign: '0.0005' };
    const partialCredit = { ...credit, allocated_krw: '1', allocated_foreign: '0.0005' };
    expect(calculateAllocation(partial, partialCredit, '1', '0.0010').debit.status).toBe('SETTLED');
    expect(() => calculateAllocation(partial, partialCredit, '1', '0.0005')).toThrow();
    expect(() => calculateAllocation(debit, credit, '1', '9999999999999999.9999'))
      .toThrowError(expect.objectContaining({ status: 409 }));
  });
});
