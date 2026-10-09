import { FieldValue } from 'firebase-admin/firestore';
import { toKstDateString, toKstDateTimeString } from '@/lib/kst';
import { stripUndefined } from '@/lib/audit/wormLogger';
import { AppUserData } from '@/lib/api-auth';
import { AccessLogEvent, bucketId } from './accessLogEntry';

export function isSizeOverflowError(err: unknown): boolean {
  const msg = String((err as any)?.message || '');
  const code = String((err as any)?.code || '');
  return (
    /exceed.*(size|limit|bytes)|maximum allowed size|1048576|too large|document.*size/i.test(msg) ||
    (code.toUpperCase().includes('RESOURCE_EXHAUSTED') && /size|large|bytes/i.test(msg))
  );
}

export interface BucketWriteResult {
  bucketDocId: string;
  overflowDocId: string;
  data: Record<string, any>;
}

export interface BuildBucketWriteOptions {
  incrementCount?: boolean;
}

export function buildBucketWrite(
  event: AccessLogEvent,
  uid: string,
  userData?: Partial<AppUserData> | Record<string, any>,
  ua?: string,
  options?: BuildBucketWriteOptions
): BucketWriteResult {
  const kstDate = toKstDateString(new Date(event.t));
  const kstHour = toKstDateTimeString(new Date(event.t)).slice(11, 13);
  const bucketDocId = bucketId(kstDate, uid);
  const overflowDocId = bucketId(kstDate, uid, kstHour);

  const cleanUa = typeof ua === 'string' ? ua.slice(0, 120) : undefined;
  const shouldIncrement = options?.incrementCount !== false;

  const data = stripUndefined({
    uid,
    name: userData?.name || (userData as any)?.user_name || undefined,
    rank: userData?.rank || undefined,
    role: userData?.role || undefined,
    ua: cleanUa,
    count: shouldIncrement ? FieldValue.increment(1) : undefined,
    last_at: FieldValue.serverTimestamp(),
    events: FieldValue.arrayUnion(event),
  });

  return {
    bucketDocId,
    overflowDocId,
    data,
  };
}
