import { safeCell } from '@/lib/excel/safeCell';

/**
 * ediSafeCell - EDI 포털 내보내기 전용 래퍼 (설계 §2-13 H)
 * 공용 safeCell(선두 = + - @ \t \r 만 처리)을 건드리지 않고,
 * 값이 ^[\t\r\n] 로 시작하거나, 선두 공백류([ \t\r\n\u00a0]*)를 건너뛴 첫 글자가
 * = + - @ 이면 '\'' 를 접두하고 그 외는 safeCell 에 맡긴다.
 * 숫자 칸(typeof value !== 'string')은 숫자 그대로 반환한다.
 */
export function ediSafeCell(value: unknown): unknown {
  if (typeof value !== 'string' || value.length === 0) {
    return value;
  }

  // 1. 선두 탭, CR, LF (\t, \r, \n) 시작 확인
  if (/^[\t\r\n]/.test(value)) {
    return `'${value}`;
  }

  // 2. 선두 공백류([ \t\r\n\u00a0]*)를 건너뛴 첫 글자가 =, +, -, @ 인지 확인
  const stripped = value.replace(/^[ \t\r\n\u00a0]+/, '');
  if (stripped.length > 0 && ['=', '+', '-', '@'].includes(stripped.charAt(0))) {
    return `'${value}`;
  }

  // 3. 그 외는 공용 safeCell 에 위임
  return safeCell(value);
}
