import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { G1, G3, G4, G5_STATIC, G7_SECTIONS } from './insuranceGuideText.logic';

describe('insuranceGuideText G3/G5 & G7 integrity', () => {
  it('G7 reuses identical objects of G1, G3, and G5_STATIC', () => {
    expect(G7_SECTIONS.length).toBe(3);
    expect(G7_SECTIONS[0]).toBe(G1);
    expect(G7_SECTIONS[1]).toBe(G3);
    expect(G7_SECTIONS[2]).toBe(G5_STATIC);
  });

  it('does not contain definitive legal penalty statements (조문 단정 없음)', () => {
    const forbiddenPhrases = [
      '처벌됩니다',
      '위법입니다',
      '형사처벌',
      '징역',
      '과태료가 부과됩니다',
    ];
    for (const sec of [G1, G3, G5_STATIC]) {
      const allText = [sec.title, ...sec.lines].join(' ');
      for (const phrase of forbiddenPhrases) {
        expect(allText).not.toContain(phrase);
      }
    }
    // G3 should use soft advisory language such as 의무와 유출 위험이 생겨
    const g3Text = G3.lines.join(' ');
    expect(g3Text).toMatch(/의무|위험/);
  });

  it('includes alien registration number alongside resident registration number (외국인등록번호 병기)', () => {
    for (const sec of [G1, G3, G5_STATIC]) {
      const allText = [sec.title, ...sec.lines].join(' ');
      expect(allText).toContain('외국인등록번호');
    }
  });

  it('all required guide and confirmation keys exist across all 4 locales (ko, en, ja, zh)', () => {
    const locales = ['ko', 'en', 'ja', 'zh'];
    const keysToCheck: string[] = [
      G1.title,
      ...G1.lines,
      G3.title,
      ...G3.lines,
      G4.message,
      G4.continueText,
      G4.closeText,
      G5_STATIC.title,
      ...G5_STATIC.lines,
    ];

    for (const loc of locales) {
      const filePath = path.resolve(process.cwd(), `src/locales/${loc}.json`);
      const raw = fs.readFileSync(filePath, 'utf8');
      const data = JSON.parse(raw);

      for (const key of keysToCheck) {
        expect(data[key], `Missing key "${key}" in ${loc}.json`).toBeDefined();
        expect(typeof data[key]).toBe('string');
        expect(data[key].length).toBeGreaterThan(0);
      }
    }
  });
});
