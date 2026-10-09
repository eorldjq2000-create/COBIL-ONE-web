/**
 * Trade Weight, Packing Totals, and Invoice Amount Validations
 * Pure functions: No I/O, no DB, no Date/ENV access.
 */

export type AmountValidationStatus = 'OK' | 'UNCERTAIN' | 'FAILED_CHECK';

export interface ParseWeightResult {
  ok: boolean;
  status: AmountValidationStatus;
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

const ALLOWED_WEIGHT_UNITS = new Set(['KG', 'KGS', 'KGM', 'LB', 'LBS']);

export function parseWeightKg(raw: unknown): ParseWeightResult {
  if (raw === null || raw === undefined || raw === '') {
    return { ok: false, status: 'FAILED_CHECK', error: 'EMPTY_WEIGHT' };
  }
  const s = String(raw).trim();
  if (!s) return { ok: false, status: 'FAILED_CHECK', error: 'EMPTY_WEIGHT' };

  if (/^\(.*\)$/.test(s) || s.startsWith('-')) {
    return { ok: false, status: 'FAILED_CHECK', error: 'NEGATIVE_WEIGHT' };
  }
  if (/e[+-]?\d+/i.test(s) || /infinity|nan/i.test(s)) {
    return { ok: false, status: 'FAILED_CHECK', error: 'INVALID_NUMBER' };
  }
  if (/\d\s+\d/.test(s)) {
    return { ok: false, status: 'UNCERTAIN', error: 'SPACE_IN_NUMBER' };
  }
  const isEuropeanDecimal = (s.includes('.') && s.includes(',') && s.indexOf('.') < s.indexOf(',')) ||
    /,\d{1,2}(\s*[a-zA-Z]+)?$/.test(s);
  if (isEuropeanDecimal) {
    return { ok: false, status: 'UNCERTAIN', error: 'COMMA_DECIMAL_FORMAT' };
  }


  const match = s.match(/^([\d,]+(?:\.\d+)?)\s*([a-zA-Z]*)$/);
  if (!match) {
    return { ok: false, status: 'UNCERTAIN', error: 'UNRECOGNIZED_WEIGHT_FORMAT' };
  }

  const numPart = match[1];
  const unitPart = match[2].toUpperCase();

  if (numPart.includes(',')) {
    const parts = numPart.split('.')[0].split(',');
    if (!/^\d{1,3}$/.test(parts[0]) || parts.slice(1).some(p => !/^\d{3}$/.test(p))) {
      return { ok: false, status: 'UNCERTAIN', error: 'MALFORMED_NUMBER_FORMAT' };
    }
  }

  if (!unitPart || !ALLOWED_WEIGHT_UNITS.has(unitPart)) {
    return { ok: false, status: 'UNCERTAIN', error: 'UNRECOGNIZED_WEIGHT_UNIT' };
  }

  const val = Number(numPart.replace(/,/g, ''));
  if (isNaN(val) || !isFinite(val) || val <= 0) {
    return { ok: false, status: 'FAILED_CHECK', error: 'NON_POSITIVE_WEIGHT' };
  }

  const isLbs = unitPart === 'LB' || unitPart === 'LBS';
  const kg = isLbs ? Math.round(val * 0.45359237 * 100) / 100 : Math.round(val * 100) / 100;
  return { ok: true, status: 'OK', kg };
}

export function validatePackingTotals(lineTotal: number, grandTotal: number): PackingTotalsResult {
  if (grandTotal <= 0 || lineTotal < 0) return { ok: false, diffRatio: 1 };
  const diffRatio = Math.abs(lineTotal - grandTotal) / grandTotal;
  return { ok: diffRatio <= 0.0050001, diffRatio };
}

export function validateInvoiceAmount(
  currencyRaw: unknown,
  totalRaw: unknown,
  lines?: Array<{ amount: unknown }>
): InvoiceAmountResult {
  if (totalRaw === null || totalRaw === undefined || String(totalRaw).trim() === '') {
    return { ok: false, status: 'FAILED_CHECK', error: 'EMPTY_TOTAL_AMOUNT' };
  }

  let currency = String(currencyRaw ?? '').trim().toUpperCase();
  if (currency === 'US$' || currency === '$') currency = 'USD';
  if (currency === 'WON' || currency === '₩') currency = 'KRW';
  if (!VALID_CURRENCIES.has(currency)) {
    return { ok: false, status: 'FAILED_CHECK', error: 'INVALID_CURRENCY' };
  }

  const totalStr = String(totalRaw).trim();
  if (/^\(.*\)$/.test(totalStr) || totalStr.startsWith('-')) {
    return { ok: false, status: 'FAILED_CHECK', error: 'NEGATIVE_AMOUNT' };
  }
  if (/e[+-]?\d+/i.test(totalStr) || /infinity|nan/i.test(totalStr)) {
    return { ok: false, status: 'FAILED_CHECK', error: 'INVALID_NUMBER' };
  }
  if (/\d\s+\d/.test(totalStr)) {
    return { ok: false, status: 'UNCERTAIN', error: 'SPACE_IN_NUMBER' };
  }
  if (/,\d+$/.test(totalStr) || (totalStr.includes('.') && totalStr.includes(',') && totalStr.indexOf('.') < totalStr.indexOf(','))) {
    return { ok: false, status: 'UNCERTAIN', error: 'EUROPEAN_NUMBER_FORMAT' };
  }
  if (totalStr.includes(',')) {
    const parts = totalStr.split('.')[0].split(',');
    if (!/^\d{1,3}$/.test(parts[0]) || parts.slice(1).some(p => !/^\d{3}$/.test(p))) {
      return { ok: false, status: 'UNCERTAIN', error: 'MALFORMED_NUMBER_FORMAT' };
    }
  }

  const totalVal = Number(totalStr.replace(/,/g, ''));
  if (isNaN(totalVal) || !isFinite(totalVal) || totalVal <= 0) {
    return { ok: false, status: 'FAILED_CHECK', error: 'INVALID_TOTAL_AMOUNT' };
  }
  if (currency === 'KRW' && totalStr.includes('.')) {
    const dec = totalStr.split('.')[1];
    if (dec && Number(dec) !== 0) {
      return { ok: false, status: 'FAILED_CHECK', error: 'KRW_NO_DECIMALS' };
    }
  }

  if (lines && lines.length > 0) {
    let lineSum = 0;
    for (const item of lines) {
      const itemStr = String(item.amount ?? '').trim();
      if (!itemStr) return { ok: false, status: 'FAILED_CHECK', error: 'INVALID_LINE_AMOUNT' };
      if (currency === 'KRW' && itemStr.includes('.')) {
        const dec = itemStr.split('.')[1];
        if (dec && Number(dec) !== 0) {
          return { ok: false, status: 'FAILED_CHECK', error: 'KRW_NO_DECIMALS' };
        }
      }
      const itemVal = Number(itemStr.replace(/,/g, ''));
      if (isNaN(itemVal) || itemVal < 0) {
        return { ok: false, status: 'FAILED_CHECK', error: 'INVALID_LINE_AMOUNT' };
      }
      lineSum += itemVal;
    }

    const roundedLineSum = Math.round(lineSum * 100) / 100;
    const roundedTotal = Math.round(totalVal * 100) / 100;
    const diff = Math.abs(roundedLineSum - roundedTotal);
    const tol = (currency === 'KRW' || currency === 'JPY') ? 1.0001 : 0.010001;

    if (diff > tol) {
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

  return { ok: true, status: 'OK', normalizedCurrency: currency, normalizedTotal: totalVal };
}
