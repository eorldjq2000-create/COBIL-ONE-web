import { Timestamp } from 'firebase-admin/firestore';

interface TimestampLike {
  toMillis: () => number;
}

export function isTimestampLike(obj: unknown): obj is TimestampLike {
  return typeof obj === 'object' && obj !== null && 'toMillis' in obj;
}

export function parseCreatedAtMillis(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'number') return val;
  if (val instanceof Timestamp) return val.toMillis();
  if (isTimestampLike(val)) return val.toMillis();
  if (val instanceof Date) return val.getTime();
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

export function serializeTimestamps(val: unknown): unknown {
  if (val === null || val === undefined) return val;
  if (val instanceof Timestamp) return val.toMillis();
  if (isTimestampLike(val)) return val.toMillis();
  if (val instanceof Date) return val.getTime();
  if (Array.isArray(val)) return val.map(serializeTimestamps);
  if (typeof val === 'object') {
    const result: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      result[k] = serializeTimestamps(v);
    }
    return result;
  }
  return val;
}

export function stripSignaturesForSlim(doc: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = { ...doc };
  delete result.requester_stamp_url;

  if (Array.isArray(result.approval_line)) {
    result.approval_line = result.approval_line.map((step) => {
      if (!step || typeof step !== 'object') return step;
      const stepCopy: Record<string, unknown> = { ...(step as Record<string, unknown>) };
      delete stepCopy.stamp_url;
      if (Array.isArray(stepCopy.approvers)) {
        stepCopy.approvers = stepCopy.approvers.map((a) => {
          if (!a || typeof a !== 'object') return a;
          const aCopy: Record<string, unknown> = { ...(a as Record<string, unknown>) };
          delete aCopy.stamp_url;
          return aCopy;
        });
      }
      return stepCopy;
    });
  }
  return result;
}
