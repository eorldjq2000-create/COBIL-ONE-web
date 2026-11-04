import crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { hashRequestBody } from '@/lib/billing/seatPurchase';

export { hashRequestBody };

export const IDEMPOTENCY_KEY_REGEX = /^[A-Za-z0-9_\-:.]+$/;

export class IdempotencyKeyInvalidError extends Error {
  readonly status = 400;
  readonly code = 'IDEMPOTENCY_KEY_INVALID';
  constructor(message = '유효하지 않은 멱등키 형식입니다.') {
    super(message);
    this.name = 'IdempotencyKeyInvalidError';
  }
}

export class IdempotencyKeyReusedError extends Error {
  readonly status = 409;
  readonly code = 'IDEMPOTENCY_KEY_REUSED';
  constructor(message = '이미 다른 요청으로 사용된 멱등키입니다.') {
    super(message);
    this.name = 'IdempotencyKeyReusedError';
  }
}

export function assertValidIdempotencyKey(key: unknown): asserts key is string {
  if (typeof key !== 'string' || key.length === 0 || key.length > 128 || !IDEMPOTENCY_KEY_REGEX.test(key)) {
    throw new IdempotencyKeyInvalidError();
  }
}

export function idempotencyDocId(cc: string, uid: string, scope: string, key: string): string {
  assertValidIdempotencyKey(key);
  const payload = 'idem2|' + JSON.stringify([cc, uid, scope, key]);
  return crypto.createHash('sha256').update(payload).digest('hex');
}

export interface ClaimInTxOptions {
  cc: string;
  uid: string;
  scope: string;
  key: string;
  bodyHash: string;
}

export interface RecordInTxOptions {
  bodyHash: string;
  response: unknown;
}

export async function claimInTx(
  tx: { get: (ref: any) => Promise<any> },
  db: { collection: (name: string) => { doc: (id: string) => any } },
  opts: ClaimInTxOptions
): Promise<{ replay: any } | { claim: any }> {
  assertValidIdempotencyKey(opts.key);
  const docId = idempotencyDocId(opts.cc, opts.uid, opts.scope, opts.key);
  const ref = db.collection('IdempotencyKeys').doc(docId);
  const snap = await tx.get(ref);
  if (snap?.exists) {
    const data = snap.data() || {};
    if (data.body_hash !== opts.bodyHash) {
      throw new IdempotencyKeyReusedError();
    }
    return { replay: data.response };
  }
  return { claim: ref };
}

export function recordInTx(
  tx: { set: (ref: any, data: any) => any },
  ref: any,
  opts: RecordInTxOptions
): void {
  const sanitizedResponse = opts.response !== undefined ? JSON.parse(JSON.stringify(opts.response)) : null;
  const docData: Record<string, any> = {
    kind: 'idem_v2',
    body_hash: opts.bodyHash,
    response: sanitizedResponse,
    created_at: typeof FieldValue?.serverTimestamp === 'function' ? FieldValue.serverTimestamp() : new Date(),
    ttl: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
  };
  tx.set(ref, docData);
}
