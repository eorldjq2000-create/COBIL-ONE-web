export const FREIGHT_AMOUNT_MAX = 999_999_999;

export type ParseFreightAmountResult =
  | { ok: true; value: number | null }
  | { ok: false };

export function parseFreightAmount(v: unknown): ParseFreightAmountResult {
  if (v === null) {
    return { ok: true, value: null };
  }
  if (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= FREIGHT_AMOUNT_MAX) {
    return { ok: true, value: v === 0 ? 0 : v };
  }
  return { ok: false };
}
