import { describe, it, expect } from 'vitest';
import { todayKst } from '../../src/server/time/kstDate';

describe('PGR2C: KST 날짜 변환 (todayKst)', () => {
  it('UTC 2026-11-06T15:30Z -> 2026-11-07', () => {
    const d = new Date('2026-11-06T15:30:00Z');
    expect(todayKst(d)).toBe('2026-11-07');
  });

  it('UTC 2026-11-06T14:59Z -> 2026-11-06', () => {
    const d = new Date('2026-11-06T14:59:00Z');
    expect(todayKst(d)).toBe('2026-11-06');
  });
});
