import { createHash } from 'crypto';

/**
 * 객체를 키 순서대로 정렬하여 결정론적 JSON 문자열을 생성합니다.
 */
export function canonicalizeJson(obj: unknown): string {
  if (obj === null || typeof obj !== 'object') {
    return JSON.stringify(obj);
  }
  if (Array.isArray(obj)) {
    return `[${obj.map(canonicalizeJson).join(',')}]`;
  }
  const keys = Object.keys(obj as Record<string, unknown>).sort();
  const pairs = keys.map(
    (k) => `${JSON.stringify(k)}:${canonicalizeJson((obj as Record<string, unknown>)[k])}`
  );
  return `{${pairs.join(',')}}`;
}

/**
 * 원가 계산 입력에 대한 불변 식별용 SHA-256 해시를 산출합니다.
 */
export function computeInputHash(inputs: unknown): string {
  const canonical = canonicalizeJson(inputs);
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}
