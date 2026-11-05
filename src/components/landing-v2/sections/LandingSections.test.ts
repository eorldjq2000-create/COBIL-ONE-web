import { describe, it, expect, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import FlowSection from './FlowSection';
import SecuritySection from './SecuritySection';
import PricingSection from './PricingSection';
import FinalCtaFooter from './FinalCtaFooter';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (key: string) => key,
    language: 'ko',
  }),
}));

vi.mock('next/link', () => ({
  default: ({ children, href, ...props }: any) =>
    createElement('a', { href, ...props }, children),
}));

describe('Landing Sections (LANDING-3)', () => {
  it('FlowSection renders all 5 steps and screen paths', () => {
    const html = renderToStaticMarkup(createElement(FlowSection));
    expect(html).toContain('id="flow"');
    expect(html).toContain('STEP 01');
    expect(html).toContain('STEP 02');
    expect(html).toContain('STEP 03');
    expect(html).toContain('STEP 04');
    expect(html).toContain('STEP 05');
    expect(html).toContain('/orders/quotations');
    expect(html).toContain('/finance/journal-entries');
  });

  it('SecuritySection renders 5 DPA Annex 3 cards and no ungrounded compliance claims', () => {
    const html = renderToStaticMarkup(createElement(SecuritySection));
    expect(html).toContain('id="security"');
    expect(html).toContain('DPA 제6조 ②');
    expect(html).toContain('DPA 부속서 3 기록');
    expect(html).toContain('DPA 부속서 3 접근통제');
    expect(html).toContain('DPA 제10조 ③');
    expect(html).toContain('DPA 부속서 3 암호화');
    expect(html).not.toContain('100% COMPLIANT');
  });

  it('PricingSection renders price and core strengths without won currency symbol', () => {
    const html = renderToStaticMarkup(createElement(PricingSection, { lang: 'ko' }));
    expect(html).toContain('id="pricing"');
    expect(html).toContain('10,000');
    expect(html).not.toContain('₩');
    expect(html).toContain('/ko/register');
  });

  it('FinalCtaFooter renders CTA banner, wordmark, and legal info', () => {
    const html = renderToStaticMarkup(createElement(FinalCtaFooter, { lang: 'ko' }));
    expect(html).toContain('id="footer"');
    expect(html).toContain('COBIL-ONE');
    expect(html).toContain('143-29-02140');
    expect(html).toContain('/ko/terms');
    expect(html).toContain('/ko/privacy');
    expect(html).toContain('/ko/refund');
  });
});
