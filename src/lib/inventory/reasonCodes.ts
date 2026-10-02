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

export const REASON_LABELS: Record<ReasonCode, string> = {
  RECEIPT: '입고',
  SHIPMENT: '출하',
  PRODUCTION: '생산',
  RETURN: '반품',
  DAMAGE: '파손',
  LOSS: '분실',
  AUDIT_DIFF: '실사 차이',
  MANUAL_EDIT: '직접 수정',
  OTHER: '기타',
};

export const IN_REASONS: readonly ReasonCode[] = [
  'RECEIPT',
  'RETURN',
  'PRODUCTION',
  'OTHER',
] as const;

export const OUT_REASONS: readonly ReasonCode[] = [
  'SHIPMENT',
  'DAMAGE',
  'LOSS',
  'OTHER',
] as const;

export function parseReasonCode(v: unknown): ReasonCode | null | 'INVALID' {
  if (v === undefined || v === null || v === '') {
    return null;
  }
  if (typeof v === 'string' && (INVENTORY_REASON_CODES as readonly string[]).includes(v)) {
    return v as ReasonCode;
  }
  return 'INVALID';
}
