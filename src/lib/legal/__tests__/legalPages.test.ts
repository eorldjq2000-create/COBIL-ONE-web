import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sellerEnvironment as env, sellerEnvNames } from './sellerFixtures';

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (key: string) => key }) }));

const baseline = JSON.parse(readFileSync(new URL('./fixtures/defaultDocuments.json', import.meta.url), 'utf8'));
async function renderPages() {
  const { default: Terms } = await import('@/components/legal/TermsContent');
  const { default: Refund } = await import('@/components/legal/RefundContent');
  const { default: Privacy } = await import('@/components/legal/PrivacyContent');
  return {
    TermsContent: renderToStaticMarkup(createElement(Terms)),
    RefundContent: renderToStaticMarkup(createElement(Refund)),
    PrivacyContent: renderToStaticMarkup(createElement(Privacy)),
  };
}
beforeEach(() => {
  vi.resetModules();
  for (const name of sellerEnvNames) vi.stubEnv(name, undefined);
});
afterEach(() => vi.unstubAllEnvs());

describe('법무 페이지의 판매자 표시', () => {
  it('기본 설정의 세 페이지를 기존 렌더링 결과와 정확히 같게 유지한다', async () => {
    expect(await renderPages()).toEqual(baseline.html);
  });

  it('약관·환불·개인정보 페이지를 설정된 사업자 이름으로 표시한다', async () => {
    for (const name of sellerEnvNames) vi.stubEnv(name, env[name]);
    const pages = await renderPages();
    expect(pages.TermsContent).toContain(env.NEXT_PUBLIC_SELLER_COMPANY_NAME);
    expect(pages.TermsContent).toContain(env.NEXT_PUBLIC_SELLER_SERVICE_NAME);
    expect(pages.RefundContent).toContain(env.NEXT_PUBLIC_SELLER_SERVICE_NAME);
    expect(pages.RefundContent).toContain(env.NEXT_PUBLIC_SELLER_PHONE);
    expect(pages.RefundContent).toContain(env.NEXT_PUBLIC_SELLER_EMAIL);
    expect(pages.RefundContent).toContain(env.NEXT_PUBLIC_SELLER_OPERATING_HOURS);
    expect(pages.PrivacyContent).toContain(env.NEXT_PUBLIC_SELLER_CPO_NAME);
    for (const page of Object.values(pages)) {
      for (const previous of ['코빌원', 'eorldjq2000@gmail.com', '010-9275-9991', '010-5635-7776']) {
        expect(page).not.toContain(previous);
      }
    }
  });

  it('연락처와 책임자를 비우면 실제 화면에도 미설정이 보인다', async () => {
    for (const name of sellerEnvNames) vi.stubEnv(name, ' ');
    const pages = await renderPages();
    expect(pages.TermsContent).toContain('미설정');
    expect(pages.RefundContent).toContain('고객센터: 미설정 (미설정)');
    expect(pages.RefundContent).toContain('이메일: 미설정');
    expect(pages.PrivacyContent).toContain('- 성명: 미설정 (미설정)');
  });

  it('사업자 값의 HTML을 실행 가능한 태그로 만들지 않는다', async () => {
    vi.stubEnv('NEXT_PUBLIC_SELLER_COMPANY_NAME', '<img src=x onerror=alert(1)>');
    vi.stubEnv('NEXT_PUBLIC_SELLER_CPO_NAME', '<script>alert(1)</script>');
    const pages = await renderPages();
    expect(pages.TermsContent).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(pages.TermsContent).not.toContain('<img src=x');
    expect(pages.PrivacyContent).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(pages.PrivacyContent).not.toContain('<script>');
  });
});
