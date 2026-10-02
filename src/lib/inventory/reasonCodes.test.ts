import { describe, expect, it } from 'vitest';
import { INVENTORY_REASON_CODES, parseReasonCode } from './reasonCodes';

describe('reasonCodes', () => {
  it('undefined, null, 빈 문자열이면 null을 반환한다', () => {
    expect(parseReasonCode(undefined)).toBeNull();
    expect(parseReasonCode(null)).toBeNull();
    expect(parseReasonCode('')).toBeNull();
  });

  it('유효한 사유 코드를 정상적으로 반환한다', () => {
    for (const code of INVENTORY_REASON_CODES) {
      expect(parseReasonCode(code)).toBe(code);
    }
  });

  it('허용 목록에 없는 코드나 잘못된 타입이면 INVALID를 반환한다', () => {
    expect(parseReasonCode('UNKNOWN_CODE')).toBe('INVALID');
    expect(parseReasonCode('receipt')).toBe('INVALID');
    expect(parseReasonCode(123)).toBe('INVALID');
    expect(parseReasonCode(true)).toBe('INVALID');
    expect(parseReasonCode({})).toBe('INVALID');
  });
});
