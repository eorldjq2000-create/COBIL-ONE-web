import { describe, expect, it } from 'vitest';
import { ACCOUNT_CHART, findAccount, AccountCategory } from './accountChart';
import { systemPrompt } from '@/app/api/finance/journal/ocr/ocrConfig';

describe('src/lib/finance/accountChart', () => {
  it('has zero duplicate codes across all accounts', () => {
    const codes = ACCOUNT_CHART.map((acc) => acc.code);
    const uniqueCodes = new Set(codes);
    expect(uniqueCodes.size).toBe(codes.length);
    // 255 부가세예수금, 375 이월이익잉여금, 914 유형자산처분이익, 954 유형자산처분손실 추가
    expect(codes.length).toBe(43);
  });

  it('ensures every account belongs to one of the 5 canonical categories', () => {
    const allowedCategories: Set<AccountCategory> = new Set(['자산', '부채', '자본', '수익', '비용']);
    for (const acc of ACCOUNT_CHART) {
      expect(allowedCategories.has(acc.category)).toBe(true);
      expect(acc.code).toMatch(/^\d{3}$/);
      expect(acc.name.trim().length).toBeGreaterThan(0);
    }
  });

  it('findAccount locates accounts correctly by 3-digit code', () => {
    expect(findAccount('101')).toEqual({ id: '101', code: '101', name: '현금', category: '자산' });
    expect(findAccount('135')).toEqual({ id: '135', code: '135', name: '부가세대급금', category: '자산' });
    expect(findAccount('811')).toEqual({ id: '811', code: '811', name: '복리후생비', category: '비용' });
    expect(findAccount('830')).toEqual({ id: '830', code: '830', name: '소모품비', category: '비용' });
    expect(findAccount('833')).toEqual({ id: '833', code: '833', name: '광고선전비', category: '비용' });
    expect(findAccount('848')).toEqual({ id: '848', code: '848', name: '잡비', category: '비용' });
    expect(findAccount('999')).toBeUndefined();
  });

  it('ocrConfig prompt contains all ACCOUNT_CHART codes and excludes legacy code 502', () => {
    for (const acc of ACCOUNT_CHART) {
      expect(systemPrompt).toContain(`[${acc.code}]`);
    }
    const legacyCode = '502';
    expect(systemPrompt).not.toContain(`[${legacyCode}]`);
  });
});
