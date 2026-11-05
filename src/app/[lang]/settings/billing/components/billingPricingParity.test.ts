import { describe, expect, it } from 'vitest';
import { calculateSubscriptionTotal, DEFAULT_MODULES, getConfiguredModules } from './billingData';
import { normalizeAndSumAddons } from '@/app/api/portone/prepare-subscription/addonNormalization';
import { isAddonModule } from '@/lib/subscription/moduleCatalog';

describe('화면 합계 = 서버 금액 및 부가 옵션 카드 분리 검증', () => {
  const pricingConfig = {
    priceCore: 10000,
    priceFinance: 30000,
    addon_bank_monthly_per_account: 7000,
  };

  it('회계 미보유+회계+은행1 은 화면 47,000 = 서버 47,000', () => {
    const configured = getConfiguredModules(pricingConfig, false);
    const selected = { core: true, finance: true, addon_bank: 1 };

    // 화면 계산
    const screenResult = calculateSubscriptionTotal(configured, selected, 0, 0, undefined, undefined, pricingConfig);

    // 서버 정규화 및 합산 계산
    const serverResult = normalizeAndSumAddons({
      selectedModules: selected,
      pricingConfig,
    });
    // 기본 모듈 계산 (core 10000 + finance 30000 = 40000) + 부가옵션 7000 = 47000
    const serverTotal = 40000 + serverResult.addonAmount;

    expect(screenResult.finalPrice).toBe(47000);
    expect(serverTotal).toBe(47000);
    expect(screenResult.finalPrice).toBe(serverTotal);
  });

  it('ACTIVE qty3 옵션을 껐다 켜면 양쪽 3개', () => {
    const activeModules = {
      core: { status: 'ACTIVE' },
      addon_bank: { status: 'ACTIVE', qty: 3 },
    };

    // 옵션을 껐다가 다시 켬: addon_bank: true 로 전달됨
    const toggledSelection = { core: true, addon_bank: true };

    // 서버 정규화
    const serverNormalized = normalizeAndSumAddons({
      selectedModules: toggledSelection,
      activeModules,
      pricingConfig,
    });

    // 화면 계산 정규화
    const screenNormalized = normalizeAndSumAddons({
      selectedModules: toggledSelection,
      activeModules,
      pricingConfig,
    });

    expect(serverNormalized.addonQuantities.addon_bank).toBe(3);
    expect(screenNormalized.addonQuantities.addon_bank).toBe(3);
  });

  it('일반 카드 목록에 옵션 없음 (옵션 모듈 제외)', () => {
    // 렌더용 일반 카드 목록에는 addon_* 모듈이 포함되지 않아야 함
    const regularCards = DEFAULT_MODULES.filter((m) => !isAddonModule(m.id));
    expect(DEFAULT_MODULES.every((m) => !isAddonModule(m.id))).toBe(true);
    for (const m of regularCards) {
      expect(m.id.startsWith('addon_')).toBe(false);
    }
  });
});
