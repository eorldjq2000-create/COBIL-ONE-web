import { describe, it, expect } from 'vitest';
import { isModuleAllowed } from './trialRule';

describe('trialRule expiry check for ACTIVE status', () => {
  const baseNow = 1700000000000;
  const oneDayMs = 24 * 60 * 60 * 1000;

  it('ACTIVE + 만료일 어제 -> false', () => {
    const yesterday = baseNow - oneDayMs;
    const allowed = isModuleAllowed({
      subscriptionStatus: 'ACTIVE',
      moduleStatus: 'ACTIVE',
      subscription_end_date: yesterday,
      now: baseNow,
    });
    expect(allowed).toBe(false);
  });

  it('ACTIVE + 만료일 내일 -> moduleStatus 판정', () => {
    const tomorrow = baseNow + oneDayMs;
    expect(
      isModuleAllowed({
        subscriptionStatus: 'ACTIVE',
        moduleStatus: 'ACTIVE',
        subscription_end_date: tomorrow,
        now: baseNow,
      })
    ).toBe(true);

    expect(
      isModuleAllowed({
        subscriptionStatus: 'ACTIVE',
        moduleStatus: 'TRIAL',
        subscription_end_date: tomorrow,
        now: baseNow,
      })
    ).toBe(true);

    expect(
      isModuleAllowed({
        subscriptionStatus: 'ACTIVE',
        moduleStatus: 'INACTIVE',
        subscription_end_date: tomorrow,
        now: baseNow,
      })
    ).toBe(false);
  });

  it('ACTIVE + 만료일 없음 -> 기존 로직대로 moduleStatus 판정', () => {
    expect(
      isModuleAllowed({
        subscriptionStatus: 'ACTIVE',
        moduleStatus: 'ACTIVE',
        now: baseNow,
      })
    ).toBe(true);

    expect(
      isModuleAllowed({
        subscriptionStatus: 'ACTIVE',
        moduleStatus: 'INACTIVE',
        now: baseNow,
      })
    ).toBe(false);
  });

  it('정확히 경계 14:59:59.999Z 직후 -> false', () => {
    const expiryIso = '2026-10-04T14:59:59.999Z';
    const expiryMs = new Date(expiryIso).getTime();

    // 경계 이전 (1ms 전) -> true
    expect(
      isModuleAllowed({
        subscriptionStatus: 'ACTIVE',
        moduleStatus: 'ACTIVE',
        subscription_end_date: expiryIso,
        now: expiryMs - 1,
      })
    ).toBe(true);

    // 정확히 경계 시점 -> false
    expect(
      isModuleAllowed({
        subscriptionStatus: 'ACTIVE',
        moduleStatus: 'ACTIVE',
        subscription_end_date: expiryIso,
        now: expiryMs,
      })
    ).toBe(false);

    // 경계 직후 (1ms 후) -> false
    expect(
      isModuleAllowed({
        subscriptionStatus: 'ACTIVE',
        moduleStatus: 'ACTIVE',
        subscription_end_date: expiryIso,
        now: expiryMs + 1,
      })
    ).toBe(false);
  });

  it('subscriptionEndDate 카멜케이스 속성도 정상 판정', () => {
    const yesterday = baseNow - oneDayMs;
    expect(
      isModuleAllowed({
        subscriptionStatus: 'ACTIVE',
        moduleStatus: 'ACTIVE',
        subscriptionEndDate: yesterday,
        now: baseNow,
      })
    ).toBe(false);
  });
});
