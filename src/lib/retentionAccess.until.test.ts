import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { isDocumentAccessible } from './retentionAccess';

describe('retentionAccess - retentionUntil tests', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // System time fixed at 2026-08-19 12:00:00 KST (03:00:00 UTC)
    vi.setSystemTime(new Date('2026-08-19T03:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('retentionUntil 없음 = 기존과 동일 (5년 미만 true, 5년 경과 false)', () => {
    // 3년 전 기록
    const recent = isDocumentAccessible({
      documentDate: '2023-08-19',
      retentionUntil: undefined,
    });
    expect(recent).toBe(true);

    // 5년 1일 전 기록
    const expired = isDocumentAccessible({
      documentDate: '2021-08-18',
      retentionUntil: null,
    });
    expect(expired).toBe(false);
  });

  it('5년 지난 기록 + 미래 retentionUntil → 접근 가능', () => {
    // 2020년 기록 (5년 초과) + 2027년까지 연장
    const accessible = isDocumentAccessible({
      documentDate: '2020-01-01',
      retentionUntil: '2027-08-19',
    });
    expect(accessible).toBe(true);
  });

  it('과거 retentionUntil 은 무시하고 만료 처리 유지', () => {
    // 2020년 기록 + 2025년 만료 retentionUntil (현재 2026년 기준 과거)
    const accessible = isDocumentAccessible({
      documentDate: '2020-01-01',
      retentionUntil: '2025-01-01',
    });
    expect(accessible).toBe(false);
  });

  it('잘못된 문자열 무시 (유효하지 않은 날짜 포맷이어도 기존 만료 판단 유지)', () => {
    // 5년 경과 기록에 잘못된 날짜 문자열 전달 시 에러 없이 false 반환
    const expiredWithInvalid = isDocumentAccessible({
      documentDate: '2020-01-01',
      retentionUntil: 'not-a-valid-date-string',
    });
    expect(expiredWithInvalid).toBe(false);

    // 3년 전 기록에 잘못된 날짜 문자열 전달 시 기존 5년 유효 기간에 의해 true 반환
    const validWithInvalid = isDocumentAccessible({
      documentDate: '2023-08-19',
      retentionUntil: 'invalid-date',
    });
    expect(validWithInvalid).toBe(true);
  });
});
