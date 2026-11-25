import fs from 'fs';
import path from 'path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getBreadcrumb } from '@/components/topnav/topNavBreadcrumb';
import CompanyCodeSection from '@/components/settings/CompanyCodeSection';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'KO' }),
}));

const redirectMock = vi.hoisted(() => vi.fn((url: string) => { throw new Error(`NEXT_REDIRECT:${url}`); }));
vi.mock('next/navigation', () => ({ redirect: redirectMock }));

const ROOT = path.resolve(__dirname, '../../../..');
const LAYOUT = path.join(ROOT, 'src/app/[lang]/billing/layout.tsx');
const fallback = (_k: string, f: string) => f;
const codeProps = { appUser: { role: 'master', planType: 'FREE', company_code: 'CO-1' }, copied: false, handleCopyCode: () => {}, router: { push: () => {} } };

describe('로컬 모드 결제 진입점 숨김', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    redirectMock.mockClear();
  });

  it('L1 로컬 모드 결제 화면 이동 경로는 로컬 라이선스다', () => {
    vi.stubEnv('NEXT_PUBLIC_COBIL_LOCAL_MODE', 'true');
    expect(getBreadcrumb('/settings/billing', null, fallback)).toEqual(['로컬 라이선스', '로컬 라이선스']);
    expect(getBreadcrumb('/billing', null, fallback)).toEqual(['로컬 라이선스', '로컬 라이선스']);
  });

  it('L2 SaaS 결제 화면 이동 경로는 그대로다', () => {
    expect(getBreadcrumb('/settings/billing', null, fallback)).toEqual(['구독 및 결제 관리', '구독 및 결제 관리']);
  });

  it('L3 로컬 모드 검색 색인에 결제 메뉴가 없다', async () => {
    vi.stubEnv('NEXT_PUBLIC_COBIL_LOCAL_MODE', 'true');
    vi.resetModules();
    const { searchableShortcuts } = await import('@/data/searchableShortcuts');
    expect(searchableShortcuts.filter((s) => s.path === '/settings/billing')).toHaveLength(0);
    expect(searchableShortcuts.some((s) => s.path === '/settings')).toBe(true);
  });

  it('L4 SaaS 검색 색인에는 결제 메뉴가 있다', async () => {
    vi.resetModules();
    const { searchableShortcuts } = await import('@/data/searchableShortcuts');
    expect(searchableShortcuts.filter((s) => s.path === '/settings/billing')).toHaveLength(1);
  });

  it('L5 로컬 모드 /billing 은 설정 결제 화면(로컬 라이선스)으로 보낸다', async () => {
    expect(fs.existsSync(LAYOUT), 'src/app/[lang]/billing/layout.tsx 없음').toBe(true);
    const { default: BillingLayout } = await import(/* @vite-ignore */ LAYOUT);
    vi.stubEnv('NEXT_PUBLIC_COBIL_LOCAL_MODE', 'true');
    await expect(BillingLayout({ children: null, params: Promise.resolve({ lang: 'ko' }) })).rejects.toThrow('NEXT_REDIRECT:/ko/settings/billing');
    expect(redirectMock).toHaveBeenCalledWith('/ko/settings/billing');
    vi.unstubAllEnvs();
    const child = React.createElement('div', { id: 'pay' });
    await expect(BillingLayout({ children: child, params: Promise.resolve({ lang: 'ko' }) })).resolves.toBe(child);
  });

  it('L6 로컬 모드 회사 식별 코드는 업그레이드 안내 없이 보인다', () => {
    vi.stubEnv('NEXT_PUBLIC_COBIL_LOCAL_MODE', 'true');
    const html = renderToStaticMarkup(React.createElement(CompanyCodeSection, codeProps));
    expect(html).toContain('CO-1');
    expect(html).not.toContain('요금제를 업그레이드하고 회사 식별 코드를 잠금 해제하세요.');
  });

  it('L7 SaaS FREE 요금제는 업그레이드 안내가 그대로다', () => {
    const html = renderToStaticMarkup(React.createElement(CompanyCodeSection, codeProps));
    expect(html).toContain('요금제를 업그레이드하고 회사 식별 코드를 잠금 해제하세요.');
  });
});
