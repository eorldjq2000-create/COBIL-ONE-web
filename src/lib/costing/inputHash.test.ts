import { describe, expect, it } from 'vitest';
import { canonicalizeJson, computeInputHash } from './inputHash';

describe('inputHash', () => {
  it('동일한 객체(키 순서 무관)에 대해 항상 일치하는 SHA-256 해시를 반환한다', () => {
    const objA = { month: '2026-10', orders: [1, 2], settings: { rate: 25000, base: 'LABOR_HOURS' } };
    const objB = { settings: { base: 'LABOR_HOURS', rate: 25000 }, month: '2026-10', orders: [1, 2] };

    expect(canonicalizeJson(objA)).toBe(canonicalizeJson(objB));
    expect(computeInputHash(objA)).toBe(computeInputHash(objB));
    expect(computeInputHash(objA)).toHaveLength(64);
  });

  it('입력 데이터가 변경되면 다른 해시를 생성한다', () => {
    const hash1 = computeInputHash({ month: '2026-10', cost: 100 });
    const hash2 = computeInputHash({ month: '2026-10', cost: 101 });
    expect(hash1).not.toBe(hash2);
  });
});
