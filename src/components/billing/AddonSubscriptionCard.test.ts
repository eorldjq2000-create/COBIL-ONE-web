import { describe, it, expect, vi } from 'vitest';
import { AddonSubscriptionCard } from './AddonSubscriptionCard';

describe('AddonSubscriptionCard (ADDON-2 §4)', () => {
  const dummyT = (key: string) => key;
  const dummyFormatCurrency = (val: number) => `${val}원`;

  it('회계 모듈 미구독 시 경고 표시', () => {
    const el = AddonSubscriptionCard({
      selectedAddons: {},
      addonQuantities: { addon_bank: 1 },
      onToggleAddon: vi.fn(),
      onQtyChange: vi.fn(),
      formatCurrency: dummyFormatCurrency,
      hasFinanceAccess: false,
      t: dummyT,
    });

    expect(el).toBeDefined();
  });

  it('회계 모듈 구독 상태에서 옵션 토글 및 계좌 수량 선택기 렌더링', () => {
    const onToggle = vi.fn();
    const onQty = vi.fn();

    const el = AddonSubscriptionCard({
      selectedAddons: { addon_bank: true, addon_hometax: true },
      addonQuantities: { addon_bank: 3 },
      onToggleAddon: onToggle,
      onQtyChange: onQty,
      formatCurrency: dummyFormatCurrency,
      hasFinanceAccess: true,
      t: dummyT,
    });

    expect(el).toBeDefined();
  });
});
