import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sellerEnvironment as env, sellerEnvNames } from './sellerFixtures';

const state = vi.hoisted(() => ({ dictionary: {} as Record<string, string> }));
vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (key: string) => state.dictionary[key] ?? key }),
}));
const locales = ['en', 'ja', 'zh'] as const;
const dictionaries = Object.fromEntries(locales.map((locale) => [locale,
  JSON.parse(readFileSync(new URL(`../../../locales/${locale}.json`, import.meta.url), 'utf8')),
])) as Record<typeof locales[number], Record<string, string>>;

beforeEach(() => {
  vi.resetModules();
  state.dictionary = {};
  for (const name of sellerEnvNames) vi.stubEnv(name, undefined);
});
afterEach(() => vi.unstubAllEnvs());

async function renderPages() {
  const { default: Terms } = await import('@/components/legal/TermsContent');
  const { default: Refund } = await import('@/components/legal/RefundContent');
  return renderToStaticMarkup(createElement(Terms)) + renderToStaticMarkup(createElement(Refund));
}

describe('기존 다국어 약관의 판매자 교체', () => {
  it.each(locales)('%s 기본 번역 문구를 그대로 보존한다', async (locale) => {
    const { withLegalSeller } = await import('../sellerText');
    const entries = Object.entries(dictionaries[locale]).filter(([key]) =>
      /^코빌원\(COBIL-ONE\) (?:서비스 이용약관|결제 및 환불정책)$|^코빌원\(COBIL-ONE\)은 B2B|^본 약관은 코빌\(COBIL\)|^이란 고객사가 당사의 인증|^고객센터: 010-|^이메일: eorldjq/.test(key));
    expect(entries).toHaveLength(7);
    for (const [, translated] of entries) expect(withLegalSeller(translated)).toBe(translated);
  });

  it.each(locales)('%s 화면에서 번역은 유지하고 판매자·연락처·운영시간을 교체한다', async (locale) => {
    state.dictionary = dictionaries[locale];
    for (const name of sellerEnvNames) vi.stubEnv(name, env[name]);
    const html = await renderPages();
    for (const field of ['COMPANY_NAME', 'SERVICE_NAME', 'SERVICE_SHORT_NAME', 'PHONE', 'EMAIL', 'OPERATING_HOURS'] as const) {
      expect(html).toContain(env[`NEXT_PUBLIC_SELLER_${field}`]);
    }
    for (const previous of ['COBIL', '코빌원', 'Coville One', 'コビルワン', '010-9275-9991', 'eorldjq2000@gmail.com',
      'Weekdays 10:00 - 17:00', '平日10時～17時', '平日 10:00 - 17:00']) expect(html).not.toContain(previous);
    expect(html).toContain(state.dictionary['메인으로 돌아가기']);
  });

  it('주입한 설정의 브랜드·달러·역따옴표를 다시 치환하지 않는다', async () => {
    vi.stubEnv('NEXT_PUBLIC_SELLER_COMPANY_NAME', 'COBIL-ONE $& ${literal} `value`');
    vi.stubEnv('NEXT_PUBLIC_SELLER_SERVICE_NAME', 'ExampleERP');
    const { withLegalSeller } = await import('../sellerText');
    expect(withLegalSeller('코빌(COBIL) / 코빌원(COBIL-ONE)'))
      .toBe('COBIL-ONE $& ${literal} `value` / ExampleERP');
  });

  it('서비스 이름만 주어도 번역된 SLA에 예전 약칭이 남지 않는다', async () => {
    state.dictionary = dictionaries.en;
    vi.stubEnv('NEXT_PUBLIC_SELLER_SERVICE_NAME', 'ExampleERP');
    const html = await renderPages();
    expect(html).toContain('ExampleERP');
    expect(html).not.toContain('Coville One');
    expect(html).not.toContain('COBIL-ONE');
  });
});
