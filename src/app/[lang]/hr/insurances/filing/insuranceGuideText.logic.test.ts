import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  G1,
  g2Text,
  G7_SECTIONS,
  g1DismissKey,
} from './insuranceGuideText.logic';
import {
  FILING_BATCH_KINDS,
  FILING_AGENCIES,
  FILING_BATCH_STATUSES,
  CHIP_STATES,
} from './filingBatch.logic';

describe('insuranceGuideText.logic', () => {
  it('g2Text returns null for 0 or negative numbers and returns proper key and n for positive numbers', () => {
    expect(g2Text(0)).toBeNull();
    expect(g2Text(-5)).toBeNull();

    const result = g2Text(3);
    expect(result).not.toBeNull();
    expect(result?.n).toBe(3);
    expect(result?.key).toBe('다음 단계에서 주민등록번호 {n}명분을 입력합니다');
  });

  it('G1 lines include 외국인등록번호 and do not contain statutory assertions like 제24조', () => {
    const fullText = [G1.title, ...G1.lines].join(' ');
    expect(fullText).toContain('외국인등록번호');
    expect(fullText).not.toContain('제24조');
    expect(fullText).not.toContain('제24조의2');
  });

  it('G7_SECTIONS contains G1 and g1DismissKey formats properly', () => {
    expect(G7_SECTIONS).toContain(G1);
    expect(g1DismissKey('ACME')).toBe('cobil.filing.g1.dismissed.ACME');
  });

  it('all Korean constants in both logic files exist in ko.json, en.json, ja.json, and zh.json', () => {
    const koreanConstants = [
      ...Object.values(FILING_BATCH_KINDS),
      ...Object.values(FILING_AGENCIES),
      ...Object.values(FILING_BATCH_STATUSES),
      ...Object.values(CHIP_STATES),
      G1.title,
      ...G1.lines,
      g2Text(1)!.key,
    ];

    const localesDir = path.resolve(process.cwd(), 'src/locales');
    const languages = ['ko', 'en', 'ja', 'zh'];

    for (const lang of languages) {
      const filePath = path.join(localesDir, `${lang}.json`);
      expect(fs.existsSync(filePath), `Locale file exists: ${lang}.json`).toBe(true);

      const json = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      for (const text of koreanConstants) {
        expect(json, `Expected key "${text}" to exist in ${lang}.json`).toHaveProperty(text);
      }
    }
  });
});
