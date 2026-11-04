import { describe, it, expect } from 'vitest';
import { formatKrw, formatNumber, getStatusBadgeClass } from './subcontractUtils';

describe('Subcontract UI Utilities Unit Tests (SUB-3)', () => {
  it('1. formatKrw는 숫자를 원 단위 정수로 절사하여 한국어 원 기호와 함께 포맷팅한다', () => {
    expect(formatKrw(114000)).toBe('114,000 원');
    expect(formatKrw(1234.89)).toBe('1,234 원');
    expect(formatKrw(0)).toBe('0 원');
    expect(formatKrw(null)).toBe('0 원');
  });

  it('2. formatNumber는 3자리 콤마 숫자로 포맷팅한다', () => {
    expect(formatNumber(1000)).toBe('1,000');
    expect(formatNumber(0)).toBe('0');
    expect(formatNumber(undefined)).toBe('0');
  });

  it('3. getStatusBadgeClass는 상태별 올바른 스타일 클래스를 반환한다', () => {
    expect(getStatusBadgeClass('DRAFT')).toContain('slate');
    expect(getStatusBadgeClass('ISSUED')).toContain('blue');
    expect(getStatusBadgeClass('PARTIAL_RECEIVED')).toContain('amber');
    expect(getStatusBadgeClass('RECEIVED')).toContain('emerald');
    expect(getStatusBadgeClass('SETTLED')).toContain('purple');
    expect(getStatusBadgeClass('CANCELLED')).toContain('rose');
  });
});
