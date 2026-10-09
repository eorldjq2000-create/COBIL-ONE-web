import { describe, it, expect } from 'vitest';
import { compareRetry } from './retryCompare';

describe('compareRetry', () => {
  it('returns OK with gemini+upstage source when both values match and pass verification', () => {
    const first = { value: 'KRPUS', status: 'UNCERTAIN' as const, source: 'gemini' };
    const retry = { value: 'KRPUS', status: 'OK' as const, source: 'upstage' };

    const res = compareRetry(first, retry);
    expect(res.status).toBe('OK');
    expect(res.source).toBe('gemini+upstage');
    expect(res.value).toBe('KRPUS');
  });

  it('returns UNCERTAIN with 2 candidates when values differ', () => {
    const first = { value: 'MSKU1234567', status: 'UNCERTAIN' as const, source: 'gemini' };
    const retry = { value: 'MSKU7654321', status: 'OK' as const, source: 'upstage' };

    const res = compareRetry(first, retry);
    expect(res.status).toBe('UNCERTAIN');
    expect(res.candidates).toEqual(['MSKU1234567', 'MSKU7654321']);
    expect(res.reason).toBe('RETRY_VALUE_MISMATCH');
  });

  it('keeps original status when Upstage retry fails or returns null', () => {
    const first = { value: '12345', status: 'UNCERTAIN' as const, source: 'gemini', reason: 'ORIGINAL_REASON' };

    expect(compareRetry(first, null)).toEqual({
      status: 'UNCERTAIN',
      value: '12345',
      source: 'gemini',
      reason: 'ORIGINAL_REASON',
    });

    const failedRetry = { value: null, status: 'FAILED' as any, source: 'upstage' };
    expect(compareRetry(first, failedRetry)).toEqual({
      status: 'UNCERTAIN',
      value: '12345',
      source: 'gemini',
      reason: 'ORIGINAL_REASON',
    });
  });

  it('maintains FAILED_CHECK when retry value fails check digit or domain check', () => {
    const first = { value: 'CSQU3054384', status: 'FAILED_CHECK' as const, source: 'gemini' };
    const retry = {
      value: 'CSQU3054384',
      status: 'FAILED_CHECK' as const,
      source: 'upstage',
      reason: 'CHECK_DIGIT_MISMATCH',
    };

    const res = compareRetry(first, retry);
    expect(res.status).toBe('FAILED_CHECK');
    expect(res.reason).toBe('CHECK_DIGIT_MISMATCH');
  });
});
