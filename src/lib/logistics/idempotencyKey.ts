import { createHash } from 'crypto';

export type ParcelOperation = 'contract_save' | 'parcel_issue' | 'parcel_cancel';

export type ParseIdempotencyKeyResult =
  | { ok: true; key: string }
  | { ok: false; code: 'INVALID_IDEMPOTENCY_KEY' };

const IDEMPOTENCY_KEY_REGEX = /^[A-Za-z0-9_-]{16,64}$/;

export function parseIdempotencyKey(raw: unknown): ParseIdempotencyKeyResult {
  if (typeof raw !== 'string') {
    return { ok: false, code: 'INVALID_IDEMPOTENCY_KEY' };
  }
  const trimmed = raw.trim();
  if (!IDEMPOTENCY_KEY_REGEX.test(trimmed)) {
    return { ok: false, code: 'INVALID_IDEMPOTENCY_KEY' };
  }
  return { ok: true, key: trimmed };
}

export function opKey(cc: string, operation: ParcelOperation, key: string): string {
  return createHash('sha256')
    .update(`${cc}\0${operation}\0${key}`)
    .digest('hex')
    .slice(0, 32);
}

export function vendorOrderNo(opKeyStr: string, boxSeq: number): string {
  if (!Number.isInteger(boxSeq) || boxSeq < 1 || boxSeq > 99) {
    throw new Error(`INVALID_BOX_SEQ: boxSeq must be an integer between 1 and 99 (received ${boxSeq})`);
  }
  const seqStr = String(boxSeq).padStart(2, '0');
  return `C${opKeyStr.slice(0, 24)}${seqStr}`;
}

export function issueId(opKeyStr: string, boxSeq: number): string {
  return `${opKeyStr}_${boxSeq}`;
}

export function idempotencyLogId(operation: ParcelOperation, opKeyStr: string): string {
  return `${operation}_${opKeyStr}`;
}
