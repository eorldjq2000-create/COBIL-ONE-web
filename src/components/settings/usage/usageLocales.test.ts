import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('usageLocales', () => {
  const rootDir = process.cwd();
  const targetFiles = [
    'src/components/settings/usage/usageView.logic.ts',
    'src/components/settings/usage/UsageMonthlyCard.tsx',
    'src/components/settings/usage/useUsageMonthly.ts',
    'src/app/[lang]/orders/shipments/components/parcel/confirmChargeToast.ts',
    'src/app/[lang]/orders/shipments/components/parcel/runTrackingRefresh.ts',
  ];

  const regex = /\bt\(\s*(['"])((?:\\.|(?!\1)[^\\])*?)\1/g;
  const extractedKeys = new Set<string>();

  for (const relPath of targetFiles) {
    const fullPath = path.join(rootDir, relPath);
    if (!fs.existsSync(fullPath)) continue;
    const content = fs.readFileSync(fullPath, 'utf8');
    let match: RegExpExecArray | null;
    while ((match = regex.exec(content)) !== null) {
      extractedKeys.add(match[2]);
    }
  }

  const locales = ['ko', 'en', 'ja', 'zh'] as const;
  const localeData: Record<string, Record<string, string>> = {};
  for (const l of locales) {
    const p = path.join(rootDir, 'src/locales', `${l}.json`);
    localeData[l] = JSON.parse(fs.readFileSync(p, 'utf8'));
  }

  it('extracts at least one translation key from target files', () => {
    expect(extractedKeys.size).toBeGreaterThan(0);
  });

  it('ensures all extracted keys exist in ko, en, ja, zh locale files', () => {
    for (const key of extractedKeys) {
      for (const l of locales) {
        expect(localeData[l], `Missing key [${key}] in ${l}.json`).toHaveProperty(key);
      }
    }
  });

  it('ensures en, ja, zh values have no Korean characters', () => {
    const koreanRegex = /[가-힣]/;
    for (const key of extractedKeys) {
      for (const l of ['en', 'ja', 'zh'] as const) {
        const val = localeData[l][key];
        expect(koreanRegex.test(val), `Key [${key}] in ${l}.json contains Korean: "${val}"`).toBe(false);
      }
    }
  });

  it('ensures placeholder sets in en, ja, zh match ko', () => {
    const placeholderRegex = /\{[a-zA-Z0-9_]+\}/g;
    const extractPlaceholders = (s: string) => new Set(s.match(placeholderRegex) || []);

    for (const key of extractedKeys) {
      const koSet = extractPlaceholders(key);
      for (const l of ['en', 'ja', 'zh'] as const) {
        const valSet = extractPlaceholders(localeData[l][key]);
        expect(Array.from(valSet).sort(), `Mismatch placeholders for key [${key}] in ${l}`).toEqual(
          Array.from(koSet).sort()
        );
      }
    }
  });
});
