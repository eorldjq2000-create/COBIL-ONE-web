/**
 * Upstage Retry Comparison Logic
 * Pure function: Compares initial extraction with single-field retry result.
 */

export type FieldStatus = 'OK' | 'UNCERTAIN' | 'FAILED_CHECK';

export interface FieldComparisonInput {
  value: unknown;
  status: FieldStatus;
  source?: string;
  reason?: string;
}

export interface CompareRetryResult {
  status: FieldStatus;
  value: unknown;
  source: string;
  candidates?: unknown[];
  reason?: string;
}

function normalizeVal(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (Array.isArray(v)) {
    return v.map(x => String(x).trim().toUpperCase()).sort().join(',');
  }
  return String(v).trim().toUpperCase().replace(/\s+/g, ' ');
}

export function compareRetry(
  first: FieldComparisonInput,
  retry?: FieldComparisonInput | null
): CompareRetryResult {
  const initialSource = first.source ?? 'gemini';

  // 1. Upstage retry failed or unavailable -> Keep original status
  if (!retry || (retry as { error?: unknown }).error || retry.status === ('FAILED' as FieldStatus)) {
    return {
      status: first.status,
      value: first.value,
      source: initialSource,
      reason: first.reason,
    };
  }

  // 2. If retry result failed check (e.g. invalid check digit) -> FAILED_CHECK maintained
  if (retry.status === 'FAILED_CHECK') {
    return {
      status: 'FAILED_CHECK',
      value: retry.value ?? first.value,
      source: 'gemini+upstage',
      reason: retry.reason ?? 'RETRY_CHECK_FAILED',
    };
  }

  // If first was FAILED_CHECK and retry is not OK -> Keep FAILED_CHECK
  if (first.status === 'FAILED_CHECK' && retry.status !== 'OK') {
    return {
      status: 'FAILED_CHECK',
      value: first.value,
      source: initialSource,
      reason: first.reason,
    };
  }

  // 3. Compare values after normalization
  const normFirst = normalizeVal(first.value);
  const normRetry = normalizeVal(retry.value);

  if (normFirst === normRetry && (retry.status === 'OK' || first.status === 'OK' || normFirst !== '')) {
    // Both agreed and passed verification -> OK
    return {
      status: 'OK',
      value: retry.value,
      source: 'gemini+upstage',
    };
  }

  // Values differ -> UNCERTAIN with two candidates
  return {
    status: 'UNCERTAIN',
    value: first.value,
    source: initialSource,
    candidates: [first.value, retry.value],
    reason: 'RETRY_VALUE_MISMATCH',
  };
}
