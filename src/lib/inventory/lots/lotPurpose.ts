/**
 * LOT 감소 목적 리터럴 (설계 §4 표 · D22)
 * 호출처마다 고정 리터럴로 바인딩되어 목적 변조를 차단한다.
 */

export const LOT_PURPOSES = [
  'SALE',
  'DIRECT_OUT',
  'BARCODE_OUT',
  'PRODUCTION_INPUT',
  'TRANSFER_OUT',
  'AUDIT',
  'ADJUST',
  'ITEM_EDIT',
  'SET_QTY',
  'SUPPLIER_RETURN',
  'RETRO_OUT',
  'DISPOSAL',
  'LOT_RETURN',
  'TEST',
  'UNASSIGNED_WRITEOFF',
  'INBOUND',
] as const;

export type LotPurpose = (typeof LOT_PURPOSES)[number];

export const APPROVAL_PURPOSES: readonly LotPurpose[] = [
  'ADJUST',
  'DISPOSAL',
  'LOT_RETURN',
  'TEST',
  'UNASSIGNED_WRITEOFF',
] as const;

export const EXTERNAL_PURPOSES: readonly LotPurpose[] = [
  'DIRECT_OUT',
  'BARCODE_OUT',
  'PRODUCTION_INPUT',
] as const;

export const INTERNAL_PURPOSES: readonly LotPurpose[] = [
  'TRANSFER_OUT',
  'AUDIT',
  'ADJUST',
  'ITEM_EDIT',
  'SET_QTY',
] as const;

export const RELEASE_PURPOSES: readonly LotPurpose[] = [
  'SUPPLIER_RETURN',
  'LOT_RETURN',
  'DISPOSAL',
  'TEST',
] as const;

export function isLotPurpose(x: unknown): x is LotPurpose {
  return typeof x === 'string' && (LOT_PURPOSES as readonly string[]).includes(x);
}
