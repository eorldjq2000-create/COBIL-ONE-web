/**
 * Trade Weight, Packing Totals, and Invoice Amount Validations
 * Pure functions: No I/O, no DB, no Date/ENV access.
 */

export type AmountValidationStatus = 'OK' | 'UNCERTAIN' | 'FAILED_CHECK';

export interface ParseWeightResult {
  ok: boolean;
  kg?: number;
  error?: string;
}

export interface PackingTotalsResult {
  ok: boolean;
  diffRatio: number;
}

export interface InvoiceAmountResult {
  ok: boolean;
  status: AmountValidationStatus;
  normalizedCurrency?: string;
  normalizedTotal?: number;
  lineSum?: number;
  error?: string;
}

const VALID_CURRENCIES = new Set([
  'USD', 'EUR', 'JPY', 'GBP', 'CNY', 'CAD', 'AUD', 'CHF', 'HKD', 'SGD',
  'KRW', 'TWD', 'VND', 'THB', 'MYR', 'IDR', 'INR', 'PHP', 'NZD', 'SEK',
  'NOK', 'DKK', 'AED', 'SAR'
]);

// 1. Weight parser (kg / lbs)
export function parseWeightKg(raw: unknown): ParseWeightResult {
  if (raw === null || raw === undefined || raw === '') {
    return { ok: false, error: 'EMPTY_WEIGHT' };
  }

  const s = String(raw).trim();

  // Negative in parentheses, e.g. (1,234.56) or -123
  if (/^\(.*\)$/.test(s) || s.startsWith('-')) {
    return { ok: false, error: 'NEGATIVE_WEIGHT' };
  }

  // Reject scientific notation, Infinity, NaN
  if (/e[+-]?\d+/i.test(s) || /infinity|nan/i.test(s)) {
    return { ok: false, error: 'INVALID_NUMBER' };
  }

  const upper = s.toUpperCase();
  const isLbs = upper.includes('LBS') || upper.includes('LB') || upper.includes('POUND');

  // Strip unit words and whitespace
  const numStr = upper.replace(/[A-Z\s]/g, '');
  // Remove thousand commas
  const cleaned = numStr.replace(/,/g, '');
  const val = Number(cleaned);

  if (isNaN(val) || !isFinite(val) || val <= 0) {
    return { ok: false, error: 'NON_POSITIVE_WEIGHT' };
  }

  if (isLbs) {
    // 1 lb = 0.45359237 kg
    const kg = Math.round(val * 0.45359237 * 100) / 100;
    return { ok: true, kg };
  }

  return { ok: true, kg: Math.round(val * 100) / 100 };
}

// 2. Packing list totals: within +/- 0.5%
export function validatePackingTotals(lineTotal: number, grandTotal: number): PackingTotalsResult {
  if (grandTotal <= 0 || lineTotal < 0) {
    return { ok: false, diffRatio: 1 };
  }

  const diffRatio = Math.abs(lineTotal - grandTotal) / grandTotal;
  // Threshold: 0.5% = 0.005 (with slight epsilon for floating point representation)
  const ok = diffRatio <= 0.0050001;
  return { ok, diffRatio };
}

// 3. Invoice amount and line items validation
export function validateInvoiceAmount(
  currencyRaw: unknown,
  totalRaw: unknown,
  lines?: Array<{ amount: unknown }>
): InvoiceAmountResult {
  // Normalize Currency: e.g. US$ or USD -> USD
  let currency = String(currencyRaw ?? '').trim().toUpperCase();
  if (currency === 'US$' || currency === '$') currency = 'USD';
  if (currency === 'WON' || currency === '₩') currency = 'KRW';

  if (!VALID_CURRENCIES.has(currency)) {
    return { ok: false, status: 'FAILED_CHECK', error: 'INVALID_CURRENCY' };
  }

  // Parse Total Amount
  const totalStr = String(totalRaw ?? '').trim();

  // Reject negative in parentheses or minus
  if (/^\(.*\)$/.test(totalStr) || totalStr.startsWith('-')) {
    return { ok: false, status: 'FAILED_CHECK', error: 'NEGATIVE_AMOUNT' };
  }

  // Reject scientific notation, Infinity, NaN
  if (/e[+-]?\d+/i.test(totalStr) || /infinity|nan/i.test(totalStr)) {
    return { ok: false, status: 'FAILED_CHECK', error: 'INVALID_NUMBER' };
  }

  // Detect European format: e.g. 1.234,56 (period as thousand, comma as decimal)
  if (/^\d{1,3}(\.\d{3})*,\d{1,2}$/.test(totalStr) || (totalStr.includes(',') && !totalStr.includes('.'))) {
    // If comma is used with 2 decimal places, or period for thousand and comma for decimal
    if (/,\d{2}$/.test(totalStr)) {
      return { ok: false, status: 'UNCERTAIN', error: 'EUROPEAN_NUMBER_FORMAT' };
    }
  }

  const cleanedTotal = totalStr.replace(/,/g, '');
  const totalVal = Number(cleanedTotal);

  if (isNaN(totalVal) || !isFinite(totalVal) || totalVal < 0) {
    return { ok: false, status: 'FAILED_CHECK', error: 'INVALID_TOTAL_AMOUNT' };
  }

  // KRW must not have decimals
  if (currency === 'KRW' && totalStr.includes('.')) {
    const decimals = totalStr.split('.')[1];
    if (decimals && Number(decimals) !== 0) {
      return { ok: false, status: 'FAILED_CHECK', error: 'KRW_NO_DECIMALS' };
    }
  }

  // Validate Line Items if present
  if (lines && lines.length > 0) {
    let lineSum = 0;
    for (const item of lines) {
      const itemStr = String(item.amount ?? '').trim().replace(/,/g, '');
      const itemVal = Number(itemStr);
      if (isNaN(itemVal) || itemVal < 0) {
        return { ok: false, status: 'FAILED_CHECK', error: 'INVALID_LINE_AMOUNT' };
      }
      lineSum += itemVal;
    }

    const roundedLineSum = Math.round(lineSum * 100) / 100;
    const roundedTotal = Math.round(totalVal * 100) / 100;
    const diff = Math.abs(roundedLineSum - roundedTotal);

    // Tolerance: 1 unit for zero-decimal currencies (KRW, JPY), 0.01 (1 cent) for others
    const tolerance = (currency === 'KRW' || currency === 'JPY') ? 1.0001 : 0.010001;

    if (diff > tolerance) {
      return {
        ok: false,
        status: 'FAILED_CHECK',
        normalizedCurrency: currency,
        normalizedTotal: totalVal,
        lineSum: roundedLineSum,
        error: 'LINE_SUM_MISMATCH',
      };
    }

    return {
      ok: true,
      status: 'OK',
      normalizedCurrency: currency,
      normalizedTotal: totalVal,
      lineSum: roundedLineSum,
    };
  }

  return {
    ok: true,
    status: 'OK',
    normalizedCurrency: currency,
    normalizedTotal: totalVal,
  };
}
