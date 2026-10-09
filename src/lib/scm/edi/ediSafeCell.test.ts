import { describe, it, expect } from 'vitest';
import { ediSafeCell } from './ediSafeCell';

describe('ediSafeCell (§2-13 H, §8-6)', () => {
  it('필수 기대값 7개를 정확히 충족한다', () => {
    // 1. "\n안녕" -> "'\n안녕" (선두 LF 접두)
    expect(ediSafeCell('\n안녕')).toBe("'\n안녕");

    // 2. "\n=1+1" -> 접두
    expect(ediSafeCell('\n=1+1')).toBe("'\n=1+1");

    // 3. " =1+1" -> 접두 (선두 공백 뒤 =)
    expect(ediSafeCell(' =1+1')).toBe("' =1+1");

    // 4. "\u00a0@x" -> 접두 (선두 nbsp 뒤 @)
    expect(ediSafeCell('\u00a0@x')).toBe("'\u00a0@x");

    // 5. "  -5" (문자열) -> 접두 (선두 공백 뒤 -)
    expect(ediSafeCell('  -5')).toBe("'  -5");

    // 6. "일반" -> 그대로
    expect(ediSafeCell('일반')).toBe('일반');

    // 7. 숫자 -5 -> 숫자 그대로
    expect(ediSafeCell(-5)).toBe(-5);
  });

  it('추가 위험 문자 및 탭/CR 선두를 방어한다', () => {
    expect(ediSafeCell('\t위험')).toBe("'\t위험");
    expect(ediSafeCell('\r위험')).toBe("'\r위험");
    expect(ediSafeCell('=1+1')).toBe("'=1+1");
    expect(ediSafeCell('+100')).toBe("'+100");
    expect(ediSafeCell('-50')).toBe("'-50");
    expect(ediSafeCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(ediSafeCell('   +10')).toBe("'   +10");
  });

  it('비문자열 및 빈 문자열은 그대로 반환한다', () => {
    expect(ediSafeCell('')).toBe('');
    expect(ediSafeCell(0)).toBe(0);
    expect(ediSafeCell(12345)).toBe(12345);
    expect(ediSafeCell(true)).toBe(true);
    expect(ediSafeCell(null)).toBe(null);
    expect(ediSafeCell(undefined)).toBe(undefined);
  });
});
