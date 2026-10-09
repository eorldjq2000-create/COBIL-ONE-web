import crypto from 'crypto';
import { FieldPath, FieldValue, type Firestore } from 'firebase-admin/firestore';
import { KST_OFFSET_MS, kstDateStringAfterDays, toKstDateString } from '@/lib/kst';
import { logWORMEvent } from '@/lib/audit/wormLogger';
import { ACCESS_LOG_RETENTION_DAYS } from './accessLogScope';

export interface DayDoc { id: string; data: Record<string, any> }
export type SealStatus = 'OK' | 'TAMPERED' | 'UNSEALED';
export interface DayData { date: string; docs: DayDoc[]; status: SealStatus }
export interface DayDigest { digest: string; docs: number; events: number; bytes: number }
export type AnomalyType = 'DOWNLOAD' | 'OFF_HOURS' | 'HEAVY_ACCESS' | 'DENIED_REPEAT' | 'OVERFLOW' | 'SEAL_ISSUE';
export interface Anomaly { type: AnomalyType; date: string; uid?: string; count?: number; detail?: string }

/** 이상징후 임계값 (설계 §6) — 바꾸려면 여기 한 곳만 */
export const ANOMALY_THRESHOLDS = {
  maxEventsPerDay: 500,
  maxSubjectsPerDay: 1000,
  deniedPerDay: 5,
  offHoursFrom: 22,
  offHoursTo: 7,
};

const SEAL_BACKFILL_DAYS = 7;
const PURGE_BATCH = 400;
const PURGE_MAX_ROUNDS = 25;

const accessLogs = (db: Firestore, cc: string) => db.collection('Companies').doc(cc).collection('AccessLogs');
const sealRef = (db: Firestore, cc: string, day: string) => db.collection('Companies').doc(cc).collection('AccessLogSeals').doc(day);

/** 키 순서·Timestamp 표현과 무관하게 같은 값이면 같은 문자열 */
export function stableStringify(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value !== 'object') return JSON.stringify(value);
  const v = value as { toMillis?: () => number; toDate?: () => Date };
  if (value instanceof Date) return String(value.getTime());
  if (typeof v.toMillis === 'function') return String(v.toMillis());
  if (typeof v.toDate === 'function') return String(v.toDate().getTime());
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const o = value as Record<string, unknown>;
  const keys = Object.keys(o).filter((k) => o[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(o[k])}`).join(',')}}`;
}

export function digestDay(docs: DayDoc[]): DayDigest {
  const sorted = [...docs].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const text = sorted.map((d) => `${d.id}\t${stableStringify(d.data)}`).join('\n');
  const events = sorted.reduce((sum, d) => sum + (Array.isArray(d.data.events) ? d.data.events.length : 0), 0);
  return { digest: crypto.createHash('sha256').update(text).digest('hex'), docs: sorted.length, events, bytes: Buffer.byteLength(text) };
}

export type SealDaySkipped = 'OUTBOX_PENDING' | 'CHANGED';
export type SealDayResult = { day: string; digest?: string; docs?: number; events?: number; bytes?: number; skipped?: SealDaySkipped };

/** 날짜 D 의 버킷(D_uid, D_uid_hHH)을 문서 ID 범위로 읽는다 */
export async function loadDay(db: Firestore, cc: string, day: string, tx?: any): Promise<DayDoc[]> {
  const query = accessLogs(db, cc).where(FieldPath.documentId(), '>=', `${day}_`).where(FieldPath.documentId(), '<', `${day}\``);
  const snap = tx ? await tx.get(query) : await query.get();
  return snap.docs.map((d: any) => ({ id: d.id, data: d.data() as Record<string, any> }));
}

/** 하루를 봉인: outbox 0건 확인 → WORM 체인 연결 → 봉인 문서 생성 */
export async function sealDay(db: Firestore, cc: string, day: string): Promise<SealDayResult> {
  const outboxCol = db.collection('Companies').doc(cc).collection('AccessLogOutbox');
  const outboxSnap = await outboxCol.where('day', '==', day).limit(1).get();
  if (!outboxSnap.empty) return { day, skipped: 'OUTBOX_PENDING' };

  const sum = digestDay(await loadDay(db, cc, day));
  const worm = await logWORMEvent({
    company_code: cc, operator_uid: 'system', actionType: 'ACCESS_LOG_SEAL', targetModule: 'access_log', targetId: day,
    after_state: { digest: sum.digest, docs: sum.docs, events: sum.events },
  });

  const sRef = sealRef(db, cc, day);
  const sealData = { ...sum, worm_log_id: worm.logId, sealed_at: FieldValue.serverTimestamp() };
  await sRef.create(sealData);

  return { day, ...sum };
}

/** 트랜잭션 내에서 outbox 0건 재확인 + 버킷 digest 재확인 후 봉인 문서 생성 (SEC-2) */
export async function sealDayCommitInTx(
  db: Firestore | any,
  cc: string,
  day: string,
  expectedDigest: DayDigest,
  wormLogId?: string
): Promise<SealDayResult> {
  const outboxCol = db.collection('Companies').doc(cc).collection('AccessLogOutbox');
  return await db.runTransaction(async (tx: any) => {
    const txOutboxSnap = await tx.get(outboxCol.where('day', '==', day).limit(1));
    if (!txOutboxSnap.empty) return { day, skipped: 'OUTBOX_PENDING' };

    const reloadedDocs = await loadDay(db, cc, day, tx);
    const reloadedSum = digestDay(reloadedDocs);
    if (reloadedSum.digest !== expectedDigest.digest) return { day, skipped: 'CHANGED' };

    const sRef = sealRef(db, cc, day);
    const sealData = { ...expectedDigest, worm_log_id: wormLogId, sealed_at: FieldValue.serverTimestamp() };
    await tx.create(sRef, sealData);

    return { day, ...expectedDigest };
  });
}

export async function verifyDay(db: Firestore, cc: string, day: string, preloaded?: DayDoc[]): Promise<SealStatus> {
  const seal = await sealRef(db, cc, day).get();
  if (!seal.exists) return 'UNSEALED';
  const sum = digestDay(preloaded ?? (await loadDay(db, cc, day)));
  return seal.data()?.digest === sum.digest ? 'OK' : 'TAMPERED';
}

/** 최근 7일(오늘 제외) 중 미봉인 날을 봉인한다. 버킷이 0개인 날도 봉인한다 */
export async function sealRecent(db: Firestore, cc: string, now: Date = new Date()) {
  const sealed: Array<DayDigest & { day: string }> = [];
  for (let i = 1; i <= SEAL_BACKFILL_DAYS; i++) {
    const day = kstDateStringAfterDays(-i, now);
    if ((await sealRef(db, cc, day).get()).exists) continue;
    const res = await sealDay(db, cc, day);
    if (!res.skipped && res.digest !== undefined) {
      sealed.push(res as DayDigest & { day: string });
    }
  }
  return sealed;
}

/** cutoff(YYYY-MM-DD) 이전 날짜의 버킷을 지운다. cutoff 당일은 남기며, 어제·오늘 이후는 절대 지우지 않는다 */
export async function purgeBefore(db: Firestore, cc: string, cutoff: string): Promise<number> {
  if (cutoff > kstDateStringAfterDays(-2)) return 0;
  let deleted = 0;
  for (let round = 0; round < PURGE_MAX_ROUNDS; round++) {
    const snap = await accessLogs(db, cc).where(FieldPath.documentId(), '<', cutoff).limit(PURGE_BATCH).get();
    if (snap.empty) break;
    const batch = db.batch();
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    deleted += snap.docs.length;
  }
  return deleted;
}

export const purgeExpired = (db: Firestore, cc: string, now: Date = new Date()) =>
  purgeBefore(db, cc, kstDateStringAfterDays(-ACCESS_LOG_RETENTION_DAYS, now));

export function isOffHours(t: number, th = ANOMALY_THRESHOLDS): boolean {
  const kst = new Date(t + KST_OFFSET_MS);
  const dow = kst.getUTCDay();
  const h = kst.getUTCHours();
  return dow === 0 || dow === 6 || h >= th.offHoursFrom || h < th.offHoursTo;
}

const isWeekday = (day: string) => {
  const dow = new Date(`${day}T00:00:00Z`).getUTCDay();
  return dow !== 0 && dow !== 6;
};

/** 설계 §6 의 이상징후 6종. today 이후 날짜는 봉인 전이므로 봉인·기록 0건 판정에서 제외 */
export function findAnomalies(days: DayData[], today: string = toKstDateString(), th = ANOMALY_THRESHOLDS): Anomaly[] {
  const out: Anomaly[] = [];
  for (const day of days) {
    const date = day.date;
    if (date < today) {
      if (day.status !== 'OK') out.push({ type: 'SEAL_ISSUE', date, detail: day.status });
      if (day.docs.length === 0 && isWeekday(date)) out.push({ type: 'SEAL_ISSUE', date, detail: 'NO_RECORDS' });
    }
    const byUid = new Map<string, Array<Record<string, any>>>();
    for (const doc of day.docs) {
      const uid = String(doc.data.uid ?? doc.id.slice(11).split('_')[0]);
      if (doc.data.overflow) out.push({ type: 'OVERFLOW', date, uid });
      const list = byUid.get(uid) ?? [];
      list.push(...(Array.isArray(doc.data.events) ? doc.data.events : []));
      byUid.set(uid, list);
    }
    for (const [uid, events] of byUid) {
      const downloads = events.filter((e) => e.k === 'DOWNLOAD').length;
      const off = events.filter((e) => isOffHours(Number(e.t), th)).length;
      const subjects = events.reduce((s, e) => s + (Array.isArray(e.s) ? e.s.length : 0), 0);
      const denied = events.filter((e) => e.r && e.r !== 'OK').length;
      if (downloads > 0) out.push({ type: 'DOWNLOAD', date, uid, count: downloads });
      if (off > 0) out.push({ type: 'OFF_HOURS', date, uid, count: off });
      if (events.length > th.maxEventsPerDay || subjects > th.maxSubjectsPerDay) {
        out.push({ type: 'HEAVY_ACCESS', date, uid, count: events.length, detail: String(subjects) });
      }
      if (denied >= th.deniedPerDay) out.push({ type: 'DENIED_REPEAT', date, uid, count: denied });
    }
  }
  return out;
}
