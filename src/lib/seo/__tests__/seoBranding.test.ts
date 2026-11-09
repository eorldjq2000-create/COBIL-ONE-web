import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { rootMetadata, ROOT_TITLE_TEMPLATE, mergeRootMetadata } from '@/lib/seo/rootMetadata';
import { generateLocalizedMetadata } from '@/lib/seo/metadata';
import { generateJsonLdData } from '@/lib/seo/jsonld';
import { getBrand } from '@/config/brand';

describe('SEO Brand Integration Tests', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.resetModules();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('rootMetadata uses default brand values when env is not set', () => {
    const brand = getBrand();

    expect(ROOT_TITLE_TEMPLATE).toBe('%s | 코빌원 (COBIL-ONE)');
    expect(rootMetadata.creator).toBe('COBIL-ONE');
    expect(rootMetadata.publisher).toBe('COBIL-ONE');
    expect(rootMetadata.openGraph?.siteName).toBe('COBIL-ONE');
    expect(rootMetadata.icons).toEqual({
      icon: '/favicon.ico',
      shortcut: '/favicon.ico',
      apple: '/icon-192x192.png',
    });
    expect(rootMetadata.description).toBe(brand.seo.descriptionKo);
  });

  it('generateLocalizedMetadata produces localized meta matching brand config', () => {
    const koMeta = generateLocalizedMetadata('ko');
    expect(koMeta.title).toBe('코빌원 (COBIL-ONE) - 글로벌 AI 기반 통합 ERP & SCM·MES 솔루션');
    expect(koMeta.openGraph?.siteName).toBe('COBIL-ONE');
    expect(koMeta.keywords).toContain('코빌원');
    expect(koMeta.keywords).toContain('COBIL-ONE');

    const enMeta = generateLocalizedMetadata('en');
    expect(enMeta.title).toContain('COBIL-ONE');
    expect(enMeta.openGraph?.siteName).toBe('COBIL-ONE');
  });

  it('generateJsonLdData produces Schema.org organization & software application with brand info', () => {
    const jsonLd = generateJsonLdData({
      lang: 'ko',
      price: 99000,
      contact: '010-9275-9991',
      email: 'eorldjq2000@gmail.com',
    });

    expect(jsonLd['@context']).toBe('https://schema.org');
    const org = jsonLd['@graph'][0];
    const app = jsonLd['@graph'][1];

    expect(org['@type']).toBe('Organization');
    expect(org.name).toBe('COBIL-ONE');
    expect(org.url).toBe('https://cobilone.cobil.kr');
    expect(org.contactPoint?.telephone).toBe('010-9275-9991');
    expect(org.contactPoint?.email).toBe('eorldjq2000@gmail.com');

    expect(app['@type']).toBe('SoftwareApplication');
    expect(app.name).toBe('COBIL-ONE AI Integrated ERP');
    expect(app.offers?.price).toBe('99000');
    expect(app.offers?.priceCurrency).toBe('KRW');
  });

  it('mergeRootMetadata correctly combines localized metadata with ROOT_TITLE_TEMPLATE', () => {
    const localized = generateLocalizedMetadata('ko');
    const merged = mergeRootMetadata(localized);

    expect(merged.title).toEqual({
      absolute: '코빌원 (COBIL-ONE) - 글로벌 AI 기반 통합 ERP & SCM·MES 솔루션 | 코빌원 (COBIL-ONE)',
    });
  });
});
