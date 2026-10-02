/**
 * safeCell - 엑셀 수식 주입(CSV/Formula Injection) 방어 유틸리티
 * 값의 첫 문자가 '=', '+', '-', '@', '\t', '\r' 인 경우 문자열 앞에 작은따옴표(')를 접두한다.
 */
const DANGEROUS_PREFIXES = ['=', '+', '-', '@', '\t', '\r'];

export function safeCell(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }

  if (value.length === 0) {
    return value;
  }

  const firstChar = value.charAt(0);
  if (DANGEROUS_PREFIXES.includes(firstChar)) {
    return `'${value}`;
  }

  return value;
}
