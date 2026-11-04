export type VatProvider = 'POPBILL_HOMETAX' | 'EXCEL_ONLY';

/**
 * Normalizes legacy and current VAT provider strings to supported values.
 * Legacy: POPBILL -> POPBILL_HOMETAX, HOMETAX_DIRECT / CARD_SCRAPING -> EXCEL_ONLY
 */
export function normalizeVatProvider(raw: unknown): VatProvider {
  if (typeof raw !== 'string') {
    return 'EXCEL_ONLY';
  }
  const trimmed = raw.trim().toUpperCase();
  if (trimmed === 'POPBILL' || trimmed === 'POPBILL_HOMETAX') {
    return 'POPBILL_HOMETAX';
  }
  return 'EXCEL_ONLY';
}
