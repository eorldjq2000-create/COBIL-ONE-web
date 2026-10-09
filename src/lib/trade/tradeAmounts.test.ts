import { describe, it, expect } from 'vitest';
import { parseWeightKg, validatePackingTotals, validateInvoiceAmount } from './tradeAmounts';

describe('Trade Amounts Validation', () => {
  describe('parseWeightKg', () => {
    it('parses metric weight with units and commas', () => {
      const res = parseWeightKg('12,345.6 KGS');
      expect(res.ok).toBe(true);
      expect(res.status).toBe('OK');
      expect(res.kg).toBe(12345.6);
    });

    it('converts LBS to KG correctly', () => {
      // 27,000 LBS * 0.45359237 = 12246.99
      const res = parseWeightKg('27,000 LBS');
      expect(res.ok).toBe(true);
      expect(res.status).toBe('OK');
      expect(res.kg).toBe(12246.99);
    });

    it('rejects 0, negative values, and parentheses format', () => {
      expect(parseWeightKg('0 KGS').ok).toBe(false);
      expect(parseWeightKg('0 KGS').status).toBe('FAILED_CHECK');
      expect(parseWeightKg('-100 KG').ok).toBe(false);
      expect(parseWeightKg('-100 KG').status).toBe('FAILED_CHECK');
      expect(parseWeightKg('(1,234.56)').ok).toBe(false);
      expect(parseWeightKg('(1,234.56)').status).toBe('FAILED_CHECK');
    });

    it('rejects scientific notation, Infinity, and NaN', () => {
      expect(parseWeightKg('1e5').ok).toBe(false);
      expect(parseWeightKg('1e5').status).toBe('FAILED_CHECK');
      expect(parseWeightKg('Infinity').ok).toBe(false);
      expect(parseWeightKg('NaN').ok).toBe(false);
    });

    it('marks non-whitelisted units and European formats as UNCERTAIN', () => {
      expect(parseWeightKg('20 MT').status).toBe('UNCERTAIN');
      expect(parseWeightKg('5 TONS').status).toBe('UNCERTAIN');
      expect(parseWeightKg('500 G').status).toBe('UNCERTAIN');
      expect(parseWeightKg('12.345,6 KGS').status).toBe('UNCERTAIN');
    });
  });

  describe('validatePackingTotals', () => {
    it('accepts line totals within +/- 0.5% boundary', () => {
      // 0.4% diff
      expect(validatePackingTotals(1004, 1000).ok).toBe(true);
      // exactly 0.5% diff
      expect(validatePackingTotals(1005, 1000).ok).toBe(true);
      expect(validatePackingTotals(995, 1000).ok).toBe(true);
    });

    it('rejects line totals exceeding 0.5% boundary', () => {
      // 0.6% diff
      expect(validatePackingTotals(1006, 1000).ok).toBe(false);
      expect(validatePackingTotals(994, 1000).ok).toBe(false);
    });
  });

  describe('validateInvoiceAmount', () => {
    it('validates exact match and 1-cent discrepancy for USD', () => {
      const lines = [
        { amount: '100.00' },
        { amount: '200.00' },
      ];
      // Exact match
      const res1 = validateInvoiceAmount('USD', '300.00', lines);
      expect(res1.ok).toBe(true);
      expect(res1.status).toBe('OK');

      // 1 cent difference (allowed)
      const res2 = validateInvoiceAmount('US$', '300.01', lines);
      expect(res2.ok).toBe(true);
      expect(res2.status).toBe('OK');
      expect(res2.normalizedCurrency).toBe('USD');

      // 2 cents difference (rejected)
      const res3 = validateInvoiceAmount('USD', '300.02', lines);
      expect(res3.ok).toBe(false);
      expect(res3.status).toBe('FAILED_CHECK');
    });

    it('rejects decimals for KRW currency', () => {
      expect(validateInvoiceAmount('KRW', '1000000').ok).toBe(true);
      const res = validateInvoiceAmount('KRW', '1000000.50');
      expect(res.ok).toBe(false);
      expect(res.status).toBe('FAILED_CHECK');

      const resLine = validateInvoiceAmount('KRW', '1000000', [{ amount: '500000.50' }, { amount: '499999.50' }]);
      expect(resLine.ok).toBe(false);
      expect(resLine.status).toBe('FAILED_CHECK');
    });

    it('marks European formatted amounts as UNCERTAIN', () => {
      const res = validateInvoiceAmount('EUR', '1.234,56');
      expect(res.status).toBe('UNCERTAIN');
      expect(res.error).toBe('EUROPEAN_NUMBER_FORMAT');
    });

    it('rejects unsupported currency codes', () => {
      const res = validateInvoiceAmount('XYZ', '100.00');
      expect(res.ok).toBe(false);
      expect(res.status).toBe('FAILED_CHECK');
    });

    it('rejects negative, scientific amounts, zero or empty total', () => {
      expect(validateInvoiceAmount('USD', '(1,234.56)').status).toBe('FAILED_CHECK');
      expect(validateInvoiceAmount('USD', '1e5').status).toBe('FAILED_CHECK');
      expect(validateInvoiceAmount('USD', '0').status).toBe('FAILED_CHECK');
      expect(validateInvoiceAmount('USD', '').status).toBe('FAILED_CHECK');
    });
  });
});
