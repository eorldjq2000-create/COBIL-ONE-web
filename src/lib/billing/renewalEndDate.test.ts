import { describe, expect, it } from 'vitest';
import { computeRenewalEndDate, isSameModuleConfig } from './renewalEndDate';

describe('computeRenewalEndDate', () => {
  it('만료 10일 남은 갱신 → 기존 만료일+1개월', () => {
    // now: 2026-10-04 10:00:00 KST (2026-10-04T01:00:00Z)
    // currentEnd: 2026-10-14 23:59:59.999 KST (2026-10-14T14:59:59.999Z)
    const now = new Date('2026-10-04T01:00:00Z');
    const currentEnd = new Date('2026-10-14T14:59:59.999Z');

    const result = computeRenewalEndDate(currentEnd, now, 1);
    expect(result.toISOString()).toBe('2026-11-14T14:59:59.999Z');
  });

  it('이미 만료 → 오늘+1개월', () => {
    // now: 2026-10-04 10:00:00 KST (2026-10-04T01:00:00Z)
    // currentEnd: 2026-10-01 23:59:59.999 KST (과거 만료)
    const now = new Date('2026-10-04T01:00:00Z');
    const currentEnd = new Date('2026-10-01T14:59:59.999Z');

    const result = computeRenewalEndDate(currentEnd, now, 1);
    expect(result.toISOString()).toBe('2026-11-04T14:59:59.999Z');
  });

  it('currentEnd null → 오늘+1개월', () => {
    const now = new Date('2026-10-04T01:00:00Z');
    const result = computeRenewalEndDate(null, now, 1);
    expect(result.toISOString()).toBe('2026-11-04T14:59:59.999Z');
  });

  it('1월 31일 만료 → 2월 말일 (평년 2/28, 윤년 2/29)', () => {
    // 2026년 평년: 1월 31일 23:59:59.999 KST (2026-01-31T14:59:59.999Z)
    const now2026 = new Date('2026-01-20T01:00:00Z');
    const end2026 = new Date('2026-01-31T14:59:59.999Z');
    const res2026 = computeRenewalEndDate(end2026, now2026, 1);
    expect(res2026.toISOString()).toBe('2026-02-28T14:59:59.999Z');

    // 2028년 윤년: 1월 31일 23:59:59.999 KST (2028-01-31T14:59:59.999Z)
    const now2028 = new Date('2028-01-20T01:00:00Z');
    const end2028 = new Date('2028-01-31T14:59:59.999Z');
    const res2028 = computeRenewalEndDate(end2028, now2028, 1);
    expect(res2028.toISOString()).toBe('2028-02-29T14:59:59.999Z');
  });

  it('결과 시각이 항상 KST 23:59:59.999 (UTC 기준 14:59:59.999Z)', () => {
    const now = new Date('2026-05-15T03:30:12.345Z');
    const currentEnd = new Date('2026-05-20T08:12:00.000Z');
    const result = computeRenewalEndDate(currentEnd, now, 1);
    expect(result.toISOString().endsWith('14:59:59.999Z')).toBe(true);
  });
});

describe('isSameModuleConfig', () => {
  const companyActive = {
    subscriptionStatus: 'ACTIVE',
    activeModules: {
      core: { status: 'ACTIVE' },
      sales: { status: 'ACTIVE' },
    },
    moduleSeats: {
      sales: { extra: 2 },
    },
  };

  it('모듈과 추가 좌석이 동일하면 true 반환', () => {
    const selected = { core: true, sales: true };
    const extra = { sales: 2 };
    expect(isSameModuleConfig(companyActive, selected, extra)).toBe(true);
  });

  it('모듈 구성이 다르면 false 반환 (새 모듈 추가)', () => {
    const selected = { core: true, sales: true, scm: true };
    expect(isSameModuleConfig(companyActive, selected, { sales: 2 })).toBe(false);
  });

  it('추가 좌석 수가 다르면 false 반환', () => {
    const selected = { core: true, sales: true };
    expect(isSameModuleConfig(companyActive, selected, { sales: 5 })).toBe(false);
  });

  it('구독 상태가 ACTIVE가 아니면 false 반환', () => {
    const expiredCompany = { ...companyActive, subscriptionStatus: 'EXPIRED' };
    expect(isSameModuleConfig(expiredCompany, { core: true, sales: true })).toBe(false);
  });
});
