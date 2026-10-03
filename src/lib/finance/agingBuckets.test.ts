import { describe, it, expect } from 'vitest';
import { agingBucketOf, calcDaysDiff, AGING_BUCKET_KEYS } from './agingBuckets';

describe('agingBuckets helper', () => {
  it('구간 경계값 검증: arAging.ts:112-119 경계와 정확히 일치한다', () => {
    // CURRENT (<= 0)
    expect(agingBucketOf(-10)).toBe('CURRENT');
    expect(agingBucketOf(0)).toBe('CURRENT');

    // 1_30 (1 ~ 30)
    expect(agingBucketOf(1)).toBe('1_30');
    expect(agingBucketOf(15)).toBe('1_30');
    expect(agingBucketOf(30)).toBe('1_30');

    // 31_60 (31 ~ 60)
    expect(agingBucketOf(31)).toBe('31_60');
    expect(agingBucketOf(45)).toBe('31_60');
    expect(agingBucketOf(60)).toBe('31_60');

    // 61_90 (61 ~ 90)
    expect(agingBucketOf(61)).toBe('61_90');
    expect(agingBucketOf(75)).toBe('61_90');
    expect(agingBucketOf(90)).toBe('61_90');

    // OVER_90 (> 90)
    expect(agingBucketOf(91)).toBe('OVER_90');
    expect(agingBucketOf(365)).toBe('OVER_90');

    // UNKNOWN (null, undefined, NaN)
    expect(agingBucketOf(null)).toBe('UNKNOWN');
    expect(agingBucketOf(undefined)).toBe('UNKNOWN');
    expect(agingBucketOf(NaN)).toBe('UNKNOWN');
  });

  it('calcDaysDiff: 오늘 기준 발생일 일수 차이를 정확히 계산한다', () => {
    const today = '2026-10-03';
    expect(calcDaysDiff(today, '2026-10-03')).toBe(0);
    expect(calcDaysDiff(today, '2026-10-02')).toBe(1);
    expect(calcDaysDiff(today, '2026-09-03')).toBe(30);
    expect(calcDaysDiff(today, '2026-08-04')).toBe(60);
    expect(calcDaysDiff(today, '2026-10-10')).toBe(-7);
    expect(calcDaysDiff(today, null)).toBeNull();
    expect(calcDaysDiff(today, '')).toBeNull();
    expect(calcDaysDiff(today, 'invalid-date')).toBeNull();
  });

  it('모든 필수 키 목록을 제공한다', () => {
    expect(AGING_BUCKET_KEYS).toEqual(['CURRENT', '1_30', '31_60', '61_90', 'OVER_90']);
  });
});
