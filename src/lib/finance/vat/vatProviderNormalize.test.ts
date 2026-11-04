import { describe, expect, it } from 'vitest';
import { normalizeVatProvider } from './vatProviderNormalize';

describe('normalizeVatProvider', () => {
  it('converts POPBILL and POPBILL_HOMETAX to POPBILL_HOMETAX', () => {
    expect(normalizeVatProvider('POPBILL')).toBe('POPBILL_HOMETAX');
    expect(normalizeVatProvider('POPBILL_HOMETAX')).toBe('POPBILL_HOMETAX');
    expect(normalizeVatProvider('popbill')).toBe('POPBILL_HOMETAX');
    expect(normalizeVatProvider('popbill_hometax')).toBe('POPBILL_HOMETAX');
  });

  it('converts HOMETAX_DIRECT and CARD_SCRAPING to EXCEL_ONLY', () => {
    expect(normalizeVatProvider('HOMETAX_DIRECT')).toBe('EXCEL_ONLY');
    expect(normalizeVatProvider('hometax_direct')).toBe('EXCEL_ONLY');
    expect(normalizeVatProvider('CARD_SCRAPING')).toBe('EXCEL_ONLY');
    expect(normalizeVatProvider('card_scraping')).toBe('EXCEL_ONLY');
  });

  it('converts EXCEL_ONLY or unknown/empty to EXCEL_ONLY', () => {
    expect(normalizeVatProvider('EXCEL_ONLY')).toBe('EXCEL_ONLY');
    expect(normalizeVatProvider('')).toBe('EXCEL_ONLY');
    expect(normalizeVatProvider(null)).toBe('EXCEL_ONLY');
    expect(normalizeVatProvider(undefined)).toBe('EXCEL_ONLY');
    expect(normalizeVatProvider('CUSTOM_UNKNOWN')).toBe('EXCEL_ONLY');
  });
});
