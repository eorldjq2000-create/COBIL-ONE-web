import { idempotencyLogId, type ParcelOperation } from './idempotencyKey';

export const PARCEL_IDEM_SCHEMA = 'parcel_v1' as const;
export const PARCEL_IDEM_EXPIRY_DAYS = 180;
export const PARCEL_IDEM_EXPIRY_MS = PARCEL_IDEM_EXPIRY_DAYS * 24 * 60 * 60 * 1000;

export interface ParcelIdempotencyLogDoc {
  schema: 'parcel_v1';
  expires_at: number;
  operation: ParcelOperation;
  request_hash: string;
  issue_ids: string[];
  state: string;
  response: unknown;
  created_at: number;
}

export interface BuildParcelIdemLogIn {
  operation: ParcelOperation;
  requestHash: string;
  response: unknown;
  issueIds?: string[];
  state: string;
  nowMs: number;
}

export type ParcelIdemJudgeResult =
  | { ok: true; action: 'NEW' }
  | { ok: true; action: 'REPLAY'; response: unknown }
  | { ok: false; action: 'ERROR'; status: 409; code: 'IDEMPOTENCY_KEY_REUSED' }
  | { ok: false; action: 'ERROR'; status: 409; code: 'IDEMPOTENCY_SCHEMA_MISMATCH' };

export function judgeParcelIdemLog(
  existing: Record<string, any> | null | undefined,
  input: { operation: ParcelOperation; requestHash: string }
): ParcelIdemJudgeResult {
  if (!existing) {
    return { ok: true, action: 'NEW' };
  }

  if (existing.operation !== input.operation || existing.schema !== PARCEL_IDEM_SCHEMA) {
    return {
      ok: false,
      action: 'ERROR',
      status: 409,
      code: 'IDEMPOTENCY_SCHEMA_MISMATCH',
    };
  }

  if (existing.request_hash !== input.requestHash) {
    return {
      ok: false,
      action: 'ERROR',
      status: 409,
      code: 'IDEMPOTENCY_KEY_REUSED',
    };
  }

  return {
    ok: true,
    action: 'REPLAY',
    response: existing.response,
  };
}

export function buildParcelIdemLog(input: BuildParcelIdemLogIn): ParcelIdempotencyLogDoc {
  return {
    schema: PARCEL_IDEM_SCHEMA,
    expires_at: input.nowMs + PARCEL_IDEM_EXPIRY_MS,
    operation: input.operation,
    request_hash: input.requestHash,
    issue_ids: input.issueIds ?? [],
    state: input.state,
    response: input.response,
    created_at: input.nowMs,
  };
}

export async function readParcelIdemLog(
  tx: { get: (ref: any) => Promise<any> },
  db: { collection: (name: string) => any },
  cc: string,
  operation: ParcelOperation,
  opKeyStr: string
): Promise<{ ref: any; existing: ParcelIdempotencyLogDoc | null }> {
  const logId = idempotencyLogId(operation, opKeyStr);
  const ref = db
    .collection('Companies')
    .doc(cc)
    .collection('System_Idempotency_Logs')
    .doc(logId);
  const snap = await tx.get(ref);
  const existing = snap && snap.exists ? (snap.data() as ParcelIdempotencyLogDoc) : null;
  return { ref, existing };
}
