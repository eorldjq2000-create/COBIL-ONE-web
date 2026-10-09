import { FieldValue } from 'firebase-admin/firestore';
import { toKstDateString } from '@/lib/kst';
import { stripUndefined } from '@/lib/audit/wormLogger';
import { AppUserData } from '@/lib/api-auth';
import { AccessLogEvent } from './accessLogEntry';
import { buildBucketWrite, isSizeOverflowError } from './accessLogBucket';

export interface AddAccessOutboxParams {
  uid: string;
  userData?: Partial<AppUserData> | Record<string, any>;
  event: AccessLogEvent;
  ua?: string;
}

export interface RelayResult {
  success: boolean;
  status: 'SUCCESS' | 'NOT_FOUND';
  outboxId: string;
  day?: string;
}

/**
 * 업무 트랜잭션 안에서 접속기록 송신 대기함(outbox) 문서 생성
 * - outbox ID 생성 후 event.i 를 'obx_' + outboxId 로 설정
 * - tx.set 으로 트랜잭션 내 원자적 쓰기
 */
export function addAccessOutboxInTx(
  tx: any,
  db: any,
  cc: string,
  params: AddAccessOutboxParams
): string {
  const colRef = db.collection('Companies').doc(cc).collection('AccessLogOutbox');
  const outboxDocRef = colRef.doc();
  const outboxId = outboxDocRef.id;

  const eventTime = params.event.t ? new Date(params.event.t) : new Date();
  const day = toKstDateString(eventTime);

  const cleanUa = typeof params.ua === 'string' ? params.ua.slice(0, 120) : undefined;
  const userDataSummary = stripUndefined({
    name: params.userData?.name || (params.userData as any)?.user_name || undefined,
    rank: params.userData?.rank || undefined,
    role: params.userData?.role || undefined,
  });

  const outboxData = stripUndefined({
    day,
    event: {
      ...params.event,
      i: `obx_${outboxId}`,
    },
    uid: params.uid,
    userData: Object.keys(userDataSummary).length > 0 ? userDataSummary : undefined,
    ua: cleanUa,
    created_at: FieldValue.serverTimestamp(),
  });

  tx.set(outboxDocRef, outboxData);
  return outboxId;
}

/**
 * 접속기록 송신 대기함(outbox) 문서 1건을 대상 버킷에 전달하고 outbox 삭제 (한 트랜잭션)
 * - 읽기: outbox 읽기(없으면 쓰기 0) → AccessLogSeals/{day} 읽기 → 대상 버킷 읽기
 * - 봉인 여부: 미봉인이면 그 날 버킷, 봉인됐으면 오늘 버킷(late_of: 원래 날짜, t: 전달 시각, orig_t)
 * - 멱등성: 같은 i 이벤트가 이미 버킷에 있으면 count 는 올리지 않음
 * - 초과 시: 크기 초과 오류면 시간 버킷으로 1회 재시도 (F34)
 */
export async function relayAccessOutboxInTx(
  db: any,
  cc: string,
  outboxId: string,
  now: Date = new Date()
): Promise<RelayResult> {
  const tryRelay = async (useOverflow: boolean): Promise<RelayResult> => {
    return await db.runTransaction(async (tx: any) => {
      const outboxRef = db.collection('Companies').doc(cc).collection('AccessLogOutbox').doc(outboxId);
      const outboxSnap = await tx.get(outboxRef);
      if (!outboxSnap.exists) {
        return { success: false, status: 'NOT_FOUND' as const, outboxId };
      }

      const obxData = outboxSnap.data() as Record<string, any>;
      const originalDay = obxData.day;
      const rawEvent = obxData.event as AccessLogEvent;
      const uid = obxData.uid;
      const userData = obxData.userData;
      const ua = obxData.ua;

      const sealRef = db.collection('Companies').doc(cc).collection('AccessLogSeals').doc(originalDay);
      const sealSnap = await tx.get(sealRef);
      const isSealed = sealSnap.exists;

      let eventToWrite: AccessLogEvent & { late_of?: string; orig_t?: number } = { ...rawEvent };
      if (isSealed) {
        eventToWrite = {
          ...rawEvent,
          late_of: originalDay,
          orig_t: rawEvent.t,
          t: now.getTime(),
        };
      }

      const bucketResult = buildBucketWrite(eventToWrite, uid, userData, ua);
      const targetDocId = useOverflow ? bucketResult.overflowDocId : bucketResult.bucketDocId;
      const bucketRef = db.collection('Companies').doc(cc).collection('AccessLogs').doc(targetDocId);

      const bucketSnap = await tx.get(bucketRef);
      const bucketData = bucketSnap.exists ? bucketSnap.data() : undefined;
      const existingEvents = Array.isArray(bucketData?.events) ? bucketData.events : [];
      const alreadyHasEvent = existingEvents.some((e: any) => e && e.i === eventToWrite.i);

      const shouldIncrement = !alreadyHasEvent;
      const writePayload = buildBucketWrite(eventToWrite, uid, userData, ua, {
        incrementCount: shouldIncrement,
      });
      const dataToSet = useOverflow ? { ...writePayload.data, overflow: true } : writePayload.data;

      tx.set(bucketRef, dataToSet, { merge: true });
      tx.delete(outboxRef);

      return { success: true, status: 'SUCCESS' as const, outboxId, day: originalDay };
    });
  };

  try {
    return await tryRelay(false);
  } catch (err: unknown) {
    if (isSizeOverflowError(err)) {
      return await tryRelay(true);
    }
    throw err;
  }
}

/**
 * 오래된 순 limit 개 outbox relay (디스패처용)
 */
export async function relayPendingOutbox(
  db: any,
  cc: string,
  options?: { limit?: number }
): Promise<number> {
  const limitCount = options?.limit ?? 50;
  const colRef = db.collection('Companies').doc(cc).collection('AccessLogOutbox');
  const snap = await colRef.orderBy('created_at', 'asc').limit(limitCount).get();

  let relayedCount = 0;
  for (const doc of snap.docs) {
    try {
      const res = await relayAccessOutboxInTx(db, cc, doc.id);
      if (res.status === 'SUCCESS') {
        relayedCount++;
      }
    } catch (err) {
      console.warn(`[accessOutbox] Failed to relay outbox doc ${doc.id}:`, err);
    }
  }
  return relayedCount;
}
