import { describe, expect, it } from 'vitest';
import { safeCell } from './safeCell';

describe('safeCell', () => {
  it('prepends single quote to dangerous prefix characters', () => {
    expect(safeCell('=SUM(A1:A10)')).toBe("'=SUM(A1:A10)");
    expect(safeCell('+12345')).toBe("'+12345");
    expect(safeCell('-cmd|/C')).toBe("'-cmd|/C");
    expect(safeCell('@SUM')).toBe("'@SUM");
    expect(safeCell('\tTabStart')).toBe("'\tTabStart");
    expect(safeCell('\rReturnStart')).toBe("'\rReturnStart");
  });

  it('keeps normal string without modification', () => {
    expect(safeCell('홍길동')).toBe('홍길동');
    expect(safeCell('A-102')).toBe('A-102');
    expect(safeCell('01012345678')).toBe('01012345678');
    expect(safeCell('')).toBe('');
  });

  it('returns non-string values as-is', () => {
    expect(safeCell(12345)).toBe(12345);
    expect(safeCell(null)).toBeNull();
    expect(safeCell(undefined)).toBeUndefined();
    expect(safeCell(true)).toBe(true);
    const date = new Date();
    expect(safeCell(date)).toBe(date);
  });
});
