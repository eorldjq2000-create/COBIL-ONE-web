/**
 * ISO 6346 Container Number Validation & Normalization
 * Pure function: No I/O, no DB, no Date/ENV access.
 */

const LETTER_VALUES: Record<string, number> = {
  A: 10, B: 12, C: 13, D: 14, E: 15, F: 16, G: 17, H: 18, I: 19, J: 20,
  K: 21, L: 23, M: 24, N: 25, O: 26, P: 27, Q: 28, R: 29, S: 30, T: 31,
  U: 32, V: 34, W: 35, X: 36, Y: 37, Z: 38
};

export interface ContainerValidationResult {
  ok: boolean;
  normalized?: string;
  error?: string;
}

export function validateContainerNo(raw: unknown): ContainerValidationResult {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'INVALID_INPUT_TYPE' };
  }

  // Normalize: remove all spaces, hyphens and convert to uppercase
  const normalized = raw.trim().toUpperCase().replace(/[\s-]/g, '');

  // Must match exactly 4 letters followed by 7 digits (total 11 characters)
  if (!/^[A-Z]{4}\d{7}$/.test(normalized)) {
    return { ok: false, error: 'INVALID_FORMAT_OR_LENGTH' };
  }

  let sum = 0;
  for (let i = 0; i < 10; i++) {
    const char = normalized[i];
    let val: number;
    if (i < 4) {
      val = LETTER_VALUES[char] ?? 0;
    } else {
      val = Number(char);
    }
    sum += val * (1 << i);
  }

  const remainder = sum % 11;
  // ISO 6346 rule: if remainder is 10, check digit is 0
  const expectedCheckDigit = remainder === 10 ? 0 : remainder;
  const actualCheckDigit = Number(normalized[10]);

  if (expectedCheckDigit === actualCheckDigit) {
    return { ok: true, normalized };
  }

  return { ok: false, error: 'CHECK_DIGIT_MISMATCH' };
}
