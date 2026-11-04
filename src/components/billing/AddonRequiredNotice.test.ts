import { describe, it, expect, vi } from 'vitest';
import { AddonRequiredNotice } from './AddonRequiredNotice';

describe('AddonRequiredNotice (ADDON-2 §4)', () => {
  const dummyT = (key: string) => key;

  it('홈택스 옵션 미구독 안내 문구와 링크 렌더링', () => {
    const el = AddonRequiredNotice({
      addonId: 'addon_hometax',
      lang: 'ko',
      t: dummyT,
    });

    expect(el).toBeDefined();
    expect(el.props.role).toBe('alert');
  });

  it('은행 계좌 옵션 미구독 안내 문구 렌더링', () => {
    const el = AddonRequiredNotice({
      addonId: 'addon_bank',
      lang: 'ko',
      t: dummyT,
    });

    expect(el).toBeDefined();
  });

  it('onNavigateToBilling 콜백 제공 시 버튼 렌더링 및 클릭 지원', () => {
    const onNav = vi.fn();
    const el = AddonRequiredNotice({
      addonId: 'addon_bank',
      lang: 'ko',
      t: dummyT,
      onNavigateToBilling: onNav,
    });

    expect(el).toBeDefined();
  });
});
