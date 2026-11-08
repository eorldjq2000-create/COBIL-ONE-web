/**
 * Outbound Data Masking & PII Sanitizer
 * 허용 목록(Allowlist) 방식: 호출부가 허용한 키만 원문 통과, 나머지는 PII 자동 가림.
 */

// PII 탐지 정규식
const RRN_REGEX = /\b\d{6}-[1-8]\d{6}\b/g;
const CARD_REGEX = /\b(?:\d{4}[-\s]?){3}\d{1,4}\b|\b\d{14,19}\b/g;
const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const PHONE_REGEX = /\b01[0-9][-\s]?\d{3,4}[-\s]?\d{4}\b|\b0[2-8][0-9]?[-\s]?\d{3,4}[-\s]?\d{4}\b/g;
const ACCOUNT_REGEX = /(?:계좌|acc(?:ount)?\.?)\s*[:#]?\s*([0-9-]{10,20})/gi;

export interface MaskResult<T> {
  masked: T;
  maskedCount: number;
}

/**
 * 단일 문자열 내의 개인정보(PII)를 마스킹합니다.
 */
export function maskString(text: string): MaskResult<string> {
  let count = 0;

  let result = text.replace(RRN_REGEX, () => {
    count++;
    return '******-*******';
  });

  result = result.replace(CARD_REGEX, () => {
    count++;
    return '****-****-****-****';
  });

  result = result.replace(EMAIL_REGEX, () => {
    count++;
    return '***@***.***';
  });

  result = result.replace(PHONE_REGEX, () => {
    count++;
    return '***-****-****';
  });

  result = result.replace(ACCOUNT_REGEX, (match, accNum) => {
    count++;
    return match.replace(accNum, '***-***-******');
  });

  return { masked: result, maskedCount: count };
}

/**
 * JSON 객체 또는 원시 데이터를 재귀적으로 마스킹합니다.
 * @param value 검사할 값
 * @param allowedKeys 원문 유지가 허용된 키 목록 (허용 목록 방식)
 */
export function maskPersonalInfo<T>(value: T, allowedKeys?: Iterable<string>): MaskResult<T> {
  const allowedSet = allowedKeys ? new Set(allowedKeys) : null;
  let totalMaskedCount = 0;

  function traverse(val: unknown, currentKey?: string): unknown {
    if (val === null || val === undefined) return val;

    // 허용 목록에 명시된 키는 원문 그대로 통과
    if (currentKey && allowedSet && allowedSet.has(currentKey)) {
      return val;
    }

    if (typeof val === 'string') {
      const res = maskString(val);
      totalMaskedCount += res.maskedCount;
      return res.masked;
    }

    if (Array.isArray(val)) {
      return val.map((item) => traverse(item, currentKey));
    }

    if (typeof val === 'object') {
      const obj = val as Record<string, unknown>;
      const output: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(obj)) {
        output[k] = traverse(v, k);
      }
      return output;
    }

    return val;
  }

  const masked = traverse(value) as T;
  return { masked, maskedCount: totalMaskedCount };
}
