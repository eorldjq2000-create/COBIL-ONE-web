/**
 * Client-Side Hybrid PII Sanitization Guard (Regex)
 * Masks sensitive patterns (RRN, Credit Cards) before sending to external AI APIs.
 */

export function sanitizeClientPii(val: string): string {
  if (!val) return '';
  // Korean Resident Registration Number (RRN): 900101-1234567 -> 900101-1******
  let sanitized = val.replace(/(\d{6}-?)[1-4]\d{6}/g, '******');
  // Credit Card Number: 1234-5678-1234-5678 -> 1234-****-****-5678
  sanitized = sanitized.replace(/(\d{4}-?)\d{4}-?\d{4}-?(\d{4})/g, '****-****-');
  return sanitized;
}
