/**
 * OCR Data Soft Sanitizer & Fallback Module
 * 
 * Extracts and normalizes OCR parsed text.
 * Returns `null` if parsing fails (fallback to manual entry UI highlight).
 */

export function cleanAmount(rawAmount: string | number | null | undefined): number | null {
  if (rawAmount === null || rawAmount === undefined) return null;
  const str = String(rawAmount).replace(/,/g, '').replace(/[^0-9.-]/g, '');
  if (!str || isNaN(Number(str))) return null;
  return Number(str);
}

export function sanitizeDate(rawDate: string | null | undefined): string | null {
  if (!rawDate) return null;
  const cleaned = rawDate.replace(/[^\d\-\./]/g, '');
  const match = cleaned.match(/(\d{4})[\-\./](\d{2})[\-\./](\d{2})/);
  if (match) {
    return `${match[1]}-${match[2]}-${match[3]}`; // YYYY-MM-DD
  }
  return null;
}

export function sanitizeBusinessNumber(rawBizNum: string | null | undefined): string | null {
  if (!rawBizNum) return null;
  const cleaned = rawBizNum.replace(/[^\d]/g, '');
  if (cleaned.length === 10) {
    return `${cleaned.substring(0, 3)}-${cleaned.substring(3, 5)}-${cleaned.substring(5, 10)}`;
  }
  return null;
}

export function maskPII(text: string | null | undefined): string {
  if (!text) return '';
  // Mask Resident Registration Number (RRN)
  let maskedText = text.replace(/(\d{6})[- ]?([1-4]\d{6})/g, '$1-*******');
  
  // Mask Account Numbers loosely (e.g. 111-222-333333 -> 111-222-******)
  maskedText = maskedText.replace(/(\d{3,6}-\d{2,6}-)\d{4,8}/g, '$1******');
  
  return maskedText;
}
