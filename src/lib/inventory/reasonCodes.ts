export const INVENTORY_REASON_CODES = [
  'RECEIPT',
  'SHIPMENT',
  'PRODUCTION',
  'RETURN',
  'DAMAGE',
  'LOSS',
  'AUDIT_DIFF',
  'MANUAL_EDIT',
  'OTHER',
] as const;

export type ReasonCode = (typeof INVENTORY_REASON_CODES)[number];

export function parseReasonCode(v: unknown): ReasonCode | null | 'INVALID' {
  if (v === undefined || v === null || v === '') {
    return null;
  }
  if (typeof v === 'string' && (INVENTORY_REASON_CODES as readonly string[]).includes(v)) {
    return v as ReasonCode;
  }
  return 'INVALID';
}
