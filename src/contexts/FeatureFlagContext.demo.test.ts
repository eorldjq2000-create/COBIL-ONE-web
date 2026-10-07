import { describe, it, expect } from 'vitest';
import { resolveFeatureFlags } from './FeatureFlagContext';

describe('FeatureFlagContext isDemoMode 회사 단위 격리 검증', () => {
  it('전역 true·회사 없음/false → isDemoMode false (전역 데모 플래그 무시)', () => {
    // 1. 회사 플래그가 false인 경우
    const flagsWithFalse = resolveFeatureFlags(
      { isDemoMode: true },
      { isDemoMode: false },
      true
    );
    expect(flagsWithFalse.isDemoMode).toBe(false);

    // 2. 회사 플래그 문서에 isDemoMode 필드가 없거나 빈 객체인 경우
    const flagsWithEmpty = resolveFeatureFlags(
      { isDemoMode: true },
      {},
      true
    );
    expect(flagsWithEmpty.isDemoMode).toBe(false);
  });

  it('회사 true → true (해당 회사 문서에 명시적으로 켠 경우에만 반영)', () => {
    const flags = resolveFeatureFlags(
      { isDemoMode: false },
      { isDemoMode: true },
      true
    );
    expect(flags.isDemoMode).toBe(true);

    // 전역이 true이든 false이든 회사 true면 true
    const flagsBothTrue = resolveFeatureFlags(
      { isDemoMode: true },
      { isDemoMode: true },
      true
    );
    expect(flagsBothTrue.isDemoMode).toBe(true);
  });

  it('회사 코드 없음 + 전역 true → false', () => {
    const flagsWithoutCompany = resolveFeatureFlags(
      { isDemoMode: true },
      {},
      false
    );
    expect(flagsWithoutCompany.isDemoMode).toBe(false);
  });

  it('isAutoPayReady 는 전역 값 그대로 유지', () => {
    // 전역 true 시 true
    const flagsGlobalTrue = resolveFeatureFlags(
      { isAutoPayReady: true },
      { isAutoPayReady: false },
      true
    );
    expect(flagsGlobalTrue.isAutoPayReady).toBe(true);

    // 전역 false 시 false (회사가 true여도 전역만 참조)
    const flagsGlobalFalse = resolveFeatureFlags(
      { isAutoPayReady: false },
      { isAutoPayReady: true },
      true
    );
    expect(flagsGlobalFalse.isAutoPayReady).toBe(false);

    // 회사 코드 없는 분기에서도 전역 값 그대로
    const flagsNoCompany = resolveFeatureFlags(
      { isAutoPayReady: true },
      {},
      false
    );
    expect(flagsNoCompany.isAutoPayReady).toBe(true);
  });

  it('isAutoScrapingReady 는 전역 또는 회사 하나라도 true면 true 유지', () => {
    const flagsGlobal = resolveFeatureFlags(
      { isAutoScrapingReady: true },
      { isAutoScrapingReady: false },
      true
    );
    expect(flagsGlobal.isAutoScrapingReady).toBe(true);

    const flagsCompany = resolveFeatureFlags(
      { isAutoScrapingReady: false },
      { isAutoScrapingReady: true },
      true
    );
    expect(flagsCompany.isAutoScrapingReady).toBe(true);
  });
});
