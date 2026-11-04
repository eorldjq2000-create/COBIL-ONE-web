import { describe, it, expect, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import LandingV2 from './LandingV2';

// Mock LanguageContext
vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (key: string) => key,
    language: 'ko',
  }),
}));

// Mock Next.js navigation & Link
vi.mock('next/link', () => ({
  default: ({ children, href, ...props }: any) =>
    createElement('a', { href, ...props }, children),
}));

describe('LandingV2 Server/Static Markup', () => {
  it('renders all 7 section slots in static HTML without crashing', () => {
    const html = renderToStaticMarkup(createElement(LandingV2, { lang: 'ko' }));

    // Verify all 7 section identifiers are present in the DOM
    expect(html).toContain('id="hero"');
    expect(html).toContain('aria-label="trust signals"');
    expect(html).toContain('id="bento"');
    expect(html).toContain('id="flow"');
    expect(html).toContain('id="security"');
    expect(html).toContain('id="pricing"');
    expect(html).toContain('id="footer"');
  });

  it('renders data-landing attribute on root container', () => {
    const html = renderToStaticMarkup(createElement(LandingV2, { lang: 'ko' }));
    expect(html).toContain('data-landing');
  });
});
