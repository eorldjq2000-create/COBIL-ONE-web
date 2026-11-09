import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import TopNav from '../TopNav';
import enTranslations from '@/locales/en.json';
import koTranslations from '@/locales/ko.json';

let currentLang: 'EN' | 'KO' = 'EN';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    lang: currentLang,
    t: (key: string) => {
      if (currentLang === 'EN') {
        const val = (enTranslations as Record<string, unknown>)[key];
        return typeof val === 'string' ? val : key;
      }
      const val = (koTranslations as Record<string, unknown>)[key];
      return typeof val === 'string' ? val : key;
    },
    formatCurrency: (amount: unknown) => String(amount ?? 0),
  }),
}));

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@/hooks/useNormalizedPathname', () => ({
  useNormalizedPathname: () => '/dashboard',
}));

vi.mock('next-themes', () => ({
  useTheme: () => ({ theme: 'light', setTheme: vi.fn() }),
}));

vi.mock('../topnav/ThemeSegmentToggle', () => ({
  default: () => <div data-testid="theme-toggle" />,
}));

vi.mock('../topnav/LanguageSwitcher', () => ({
  default: () => <div data-testid="language-switcher" />,
}));

vi.mock('../topnav/topNavBreadcrumb', () => ({
  getBreadcrumb: () => ['대시보드', '메인'],
}));

describe('TopNav Brand Display & i18n Translation (PGR24-WL1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('TopNav를 en으로 렌더하면 상단 이름이 "Koville One"(src/locales/en.json 값)으로 번역되어 렌더링된다', () => {
    currentLang = 'EN';
    render(<TopNav />);

    // In en.json: "코빌원": "Koville One"
    const brandElement = screen.getByText('Koville One');
    expect(brandElement).toBeDefined();
    expect(brandElement.textContent).toBe('Koville One');
  });

  it('TopNav를 ko로 렌더하면 상단 이름이 기본 한글 "코빌원"으로 렌더링된다', () => {
    currentLang = 'KO';
    render(<TopNav />);

    const brandElement = screen.getByText('코빌원');
    expect(brandElement).toBeDefined();
    expect(brandElement.textContent).toBe('코빌원');
  });
});
