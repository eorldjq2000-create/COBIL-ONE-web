import { describe, expect, it } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { GEMINI_FLASH, GEMINI_PRO } from './geminiModels';

describe('geminiModels (SMALL2)', () => {
  it('상수 값이 gemini-2.5 계열로 정의되어 있어야 한다', () => {
    expect(GEMINI_FLASH).toBe('gemini-2.5-flash');
    expect(GEMINI_PRO).toBe('gemini-2.5-pro');
  });

  it('대상 소스 파일 4개에 구형 gemini-1.5 문자열이 0건이어야 한다', () => {
    const targetFiles = [
      'src/app/api/ai/advanced/route.ts',
      'src/app/api/crm/ocr/business-card/cardOcrEngine.ts',
      'src/app/api/finance/journal/ocr/journalOcrEngine.ts',
      'src/app/api/finance/tax/ocr/ocrProviders.ts',
    ];

    for (const relPath of targetFiles) {
      const fullPath = path.resolve(process.cwd(), relPath);
      const content = fs.readFileSync(fullPath, 'utf-8');
      expect(content).not.toContain('gemini-1.5');
    }
  });
});
