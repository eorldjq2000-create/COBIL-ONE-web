import React, { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { toast } from 'sonner';
import ModuleAccessNotice from '../ModuleAccessNotice';

const flagState = vi.hoisted(() => ({ readOnly: false }));
vi.mock('@/contexts/FeatureFlagContext', () => ({
  useFeatureFlags: () => flagState,
}));

vi.mock('sonner', () => ({
  toast: { error: vi.fn() },
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'KO' }),
}));

describe('ModuleAccessNotice', () => {
  it('N1 renders banner and fires toast on cobil:module-read-only event', () => {
    const { unmount } = render(<ModuleAccessNotice />);
    expect(screen.queryByTestId('module-read-only-banner')).toBeNull();

    act(() => {
      window.dispatchEvent(
        new CustomEvent('cobil:module-read-only', {
          detail: { path: '/api/v2/shipments', method: 'POST' },
        }),
      );
    });

    const banner = screen.getByTestId('module-read-only-banner');
    expect(banner).toBeDefined();
    expect(banner.textContent).toContain('결제가 정지되어 조회만 가능해요');
    const link = screen.getByRole('link', { name: '결제 화면' });
    expect(link.getAttribute('href')).toBe('/ko/settings/billing');
    expect(banner.className).toContain('sticky');
    expect(banner.className).not.toContain('fixed');
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith('결제가 정지되어 조회만 가능해요.');
    unmount();
  });

  it('N2 fires toast with action button on cobil:module-disabled event without banner', () => {
    vi.clearAllMocks();
    const { unmount } = render(<ModuleAccessNotice />);

    act(() => {
      window.dispatchEvent(
        new CustomEvent('cobil:module-disabled', {
          detail: { path: '/api/v2/shipments', method: 'GET' },
        }),
      );
    });

    expect(screen.queryByTestId('module-read-only-banner')).toBeNull();
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith(
      '이 기능은 사용 중인 모듈에 포함되어 있지 않아요.',
      expect.objectContaining({
        action: expect.objectContaining({ label: '모듈 보기' }),
      }),
    );
    unmount();
  });

  it('N3 ignores events after unmount', () => {
    vi.clearAllMocks();
    const { unmount } = render(<ModuleAccessNotice />);
    unmount();

    act(() => {
      window.dispatchEvent(
        new CustomEvent('cobil:module-read-only', { detail: { path: '/p', method: 'GET' } }),
      );
      window.dispatchEvent(
        new CustomEvent('cobil:module-disabled', { detail: { path: '/p', method: 'GET' } }),
      );
    });

    expect(toast.error).toHaveBeenCalledTimes(0);
  });

  it('N2 me/flags readOnly 이면 이벤트 없이도 띠를 보인다', () => {
    vi.clearAllMocks();
    flagState.readOnly = true;
    const { unmount } = render(<ModuleAccessNotice />);
    expect(screen.getByTestId('module-read-only-banner')).toBeDefined();
    expect(toast.error).toHaveBeenCalledTimes(0);
    flagState.readOnly = false;
    unmount();
  });
});

describe('ModuleAccessNotice 로컬 모드', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    flagState.readOnly = false;
  });

  it('N5 로컬 모드 module-disabled 토스트에는 결제 화면 버튼이 없다', () => {
    vi.clearAllMocks();
    vi.stubEnv('NEXT_PUBLIC_COBIL_LOCAL_MODE', 'true');
    const { unmount } = render(<ModuleAccessNotice />);
    act(() => {
      window.dispatchEvent(new CustomEvent('cobil:module-disabled', { detail: { path: '/api/v2/r/items', method: 'GET' } }));
    });
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(vi.mocked(toast.error).mock.calls[0]).toEqual(['이 기능은 사용 중인 모듈에 포함되어 있지 않아요.']);
    unmount();
  });

  it('N6 로컬 모드 조회 전용 띠에는 결제 화면 링크가 없다', () => {
    vi.stubEnv('NEXT_PUBLIC_COBIL_LOCAL_MODE', 'true');
    flagState.readOnly = true;
    const { unmount } = render(<ModuleAccessNotice />);
    expect(screen.getByTestId('module-read-only-banner')).toBeDefined();
    expect(screen.queryByRole('link', { name: '결제 화면' })).toBeNull();
    unmount();
  });
});
