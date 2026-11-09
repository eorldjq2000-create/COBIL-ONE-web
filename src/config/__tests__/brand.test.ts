import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { getBrand, DEFAULT_BRAND, BrandConfig } from '@/config/brand';

describe('Brand Configuration (src/config/brand.ts)', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.resetModules();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('provides default brand matching existing production values', () => {
    const brand = getBrand();

    expect(brand.name).toBe('COBIL-ONE');
    expect(brand.nameKo).toBe('코빌원');
    expect(brand.shortName).toBe('COBIL');
    expect(brand.companyName).toBe('코빌(COBIL)');
    expect(brand.siteUrl).toBe('https://cobilone.cobil.kr');
    expect(brand.domain).toBe('cobilone.cobil.kr');
    expect(brand.csPhone).toBe('010-9275-9991');
    expect(brand.csEmail).toBe('eorldjq2000@gmail.com');
    expect(brand.assets.logo).toBe('/logo.png');
    expect(brand.assets.logoWhite).toBe('/logo_transparent_white.png');
    expect(brand.assets.favicon).toBe('/favicon.ico');
    expect(brand.assets.appIcon192).toBe('/icon-192x192.png');
    expect(brand.assets.appIcon512).toBe('/icon-512x512.png');
    expect(brand.assets.ogImage).toBe('/logo.png');
    expect(brand.seo.titleTemplate).toBe('%s | 코빌원 (COBIL-ONE)');
    expect(brand.seo.descriptionKo).toContain('차세대 AI 통합 ERP 솔루션입니다');
  });

  it('prioritizes NEXT_PUBLIC_BRAND_* environment variables over defaults', async () => {
    process.env.NEXT_PUBLIC_BRAND_NAME = 'CustomERP';
    process.env.NEXT_PUBLIC_BRAND_NAME_KO = '커스텀ERP';
    process.env.NEXT_PUBLIC_BRAND_SHORT_NAME = 'Custom';
    process.env.NEXT_PUBLIC_BRAND_COMPANY_NAME = '주식회사 커스텀';
    process.env.NEXT_PUBLIC_BRAND_SITE_URL = 'https://erp.custom.com';
    process.env.NEXT_PUBLIC_BRAND_CS_PHONE = '02-1234-5678';
    process.env.NEXT_PUBLIC_BRAND_CS_EMAIL = 'support@custom.com';
    process.env.NEXT_PUBLIC_BRAND_LOGO_URL = '/custom-logo.png';
    process.env.NEXT_PUBLIC_BRAND_LOGO_WHITE_URL = '/custom-logo-white.png';

    const brand = getBrand();

    expect(brand.name).toBe('CustomERP');
    expect(brand.nameKo).toBe('커스텀ERP');
    expect(brand.shortName).toBe('Custom');
    expect(brand.companyName).toBe('주식회사 커스텀');
    expect(brand.siteUrl).toBe('https://erp.custom.com');
    expect(brand.domain).toBe('erp.custom.com');
    expect(brand.csPhone).toBe('02-1234-5678');
    expect(brand.csEmail).toBe('support@custom.com');
    expect(brand.assets.logo).toBe('/custom-logo.png');
    expect(brand.assets.logoWhite).toBe('/custom-logo-white.png');
  });

  it('falls back to NEXT_PUBLIC_SITE_URL if NEXT_PUBLIC_BRAND_SITE_URL is not set', () => {
    delete process.env.NEXT_PUBLIC_BRAND_SITE_URL;
    process.env.NEXT_PUBLIC_SITE_URL = 'https://preview.cobil.kr';

    const brand = getBrand();
    expect(brand.siteUrl).toBe('https://preview.cobil.kr');
    expect(brand.domain).toBe('preview.cobil.kr');
  });

  it('supports companyOverride parameter for multi-tenant / company-level branding', () => {
    const override: Partial<BrandConfig> = {
      name: 'TenantERP',
      nameKo: '테넌트ERP',
      companyName: '테넌트상사',
    };

    const brand = getBrand(override);

    expect(brand.name).toBe('TenantERP');
    expect(brand.nameKo).toBe('테넌트ERP');
    expect(brand.companyName).toBe('테넌트상사');
    expect(brand.shortName).toBe('COBIL'); // defaults preserved
  });

  it('strictly forbids non-public and secret env keys in client-shared brand config', () => {
    const forbiddenPatterns = ['SECRET', 'PRIVATE', 'SERVICE_ROLE', 'PASSWORD', 'TOKEN'];

    // Read brand.ts source directly via fs to extract all process.env.<KEY> references
    const brandSourcePath = path.resolve(__dirname, '../brand.ts');
    const sourceCode = fs.readFileSync(brandSourcePath, 'utf-8');

    // Extract all process.env.KEY patterns
    const matches = sourceCode.match(/process\.env\.([A-Za-z0-9_]+)/g) || [];
    const referencedKeys = Array.from(new Set(matches.map((m) => m.replace('process.env.', ''))));

    expect(referencedKeys.length).toBeGreaterThan(0);

    for (const key of referencedKeys) {
      // Must start with NEXT_PUBLIC_
      expect(key.startsWith('NEXT_PUBLIC_')).toBe(true);

      // Must not contain any forbidden secret words
      for (const forbidden of forbiddenPatterns) {
        expect(key.toUpperCase()).not.toContain(forbidden);
      }
    }

    const envKeys = Object.keys(process.env).filter((key) => key.startsWith('NEXT_PUBLIC_BRAND_'));
    for (const key of envKeys) {
      expect(key.startsWith('NEXT_PUBLIC_')).toBe(true);
      for (const forbidden of forbiddenPatterns) {
        expect(key.toUpperCase()).not.toContain(forbidden);
      }
    }
  });
});
