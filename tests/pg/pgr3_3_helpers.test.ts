import { describe, it, expect } from 'vitest';
import {
  uuid,
  txt,
  date,
  ts,
  krw,
  num,
  int4,
} from '../../src/server/resources/domains/inventory_logistics_zod';

describe('PGR3-3 열 타입 헬퍼', () => {
  it('numeric(20,6): 정수부 14자리·소수부 6자리까지', () => {
    const q = num(20, 6);
    expect(q.safeParse('12345678901234.123456').success).toBe(true);
    expect(q.safeParse('123456789012345').success).toBe(false);
    expect(q.safeParse('1.1234567').success).toBe(false);
    expect(q.safeParse('-1.5').success).toBe(true);
    expect(q.safeParse(1).success).toBe(false);
  });
  it('양수·비음수 제약은 DB check 와 맞다', () => {
    expect(num(20, 6, 'pos').safeParse('0.000000').success).toBe(false);
    expect(num(20, 6, 'pos').safeParse('0.000001').success).toBe(true);
    expect(num(20, 4, 'nonneg').safeParse('-1').success).toBe(false);
    expect(krw(true).safeParse('-1').success).toBe(false);
    expect(krw().safeParse('-1').success).toBe(true);
    expect(krw().safeParse('1234567890123456789').success).toBe(false);
  });
  it('date·timestamptz·uuid·text·integer', () => {
    expect(date().safeParse('2026-02-28').success).toBe(true);
    expect(date().safeParse('2026-02-31').success).toBe(false);
    expect(date().safeParse('26-2-1').success).toBe(false);
    expect(ts().safeParse('2026-11-07T04:00:00+09:00').success).toBe(true);
    expect(ts().safeParse('2026-11-07').success).toBe(false);
    expect(uuid().safeParse('nope').success).toBe(false);
    expect(txt(3).safeParse('  abcd ').success).toBe(false);
    expect(txt().safeParse('   ').success).toBe(false);
    expect(int4().safeParse(-1).success).toBe(false);
    expect(int4().safeParse(1.5).success).toBe(false);
  });
});
