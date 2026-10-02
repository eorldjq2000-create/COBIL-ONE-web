import { describe, expect, it } from 'vitest';
import {
  INVENTORY_REASON_CODES,
  IN_REASONS,
  OUT_REASONS,
  REASON_LABELS,
  parseReasonCode,
} from './reasonCodes';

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

  it('모든 INVENTORY_REASON_CODES에 대해 한글 라벨이 매핑되어 있다', () => {
    for (const code of INVENTORY_REASON_CODES) {
      expect(typeof REASON_LABELS[code]).toBe('string');
      expect(REASON_LABELS[code].length).toBeGreaterThan(0);
    }
    expect(REASON_LABELS.RECEIPT).toBe('입고');
    expect(REASON_LABELS.SHIPMENT).toBe('출하');
    expect(REASON_LABELS.MANUAL_EDIT).toBe('직접 수정');
  });

  it('IN_REASONS와 OUT_REASONS가 올바른 사유 코드들을 포함한다', () => {
    expect(IN_REASONS).toEqual(['RECEIPT', 'RETURN', 'PRODUCTION', 'OTHER']);
    expect(OUT_REASONS).toEqual(['SHIPMENT', 'DAMAGE', 'LOSS', 'OTHER']);
    for (const code of IN_REASONS) {
      expect(INVENTORY_REASON_CODES).toContain(code);
    }
    for (const code of OUT_REASONS) {
      expect(INVENTORY_REASON_CODES).toContain(code);
    }
  });
});
