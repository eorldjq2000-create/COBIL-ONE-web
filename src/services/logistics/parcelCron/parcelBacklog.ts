import { toKstDateString } from '@/lib/kst';
import { sendSecurityAlert } from '@/utils/alertWebhook';

export const TRACKING_BACKLOG_THRESHOLD = 100;
export const PURGE_BACKLOG_THRESHOLD = 500;
export const TWO_HOURS_MS = 2 * 60 * 60 * 1000;

export interface ParcelBacklogDeps {
  sendAlert?: (message: string) => Promise<void>;
}

export interface ParcelBacklogResult {
  checked: boolean;
  alerted: boolean;
  trackingBacklog: number;
  purgeBacklog: number;
}

export async function checkParcelBacklog(
  db: any,
  nowMs: number,
  deps?: ParcelBacklogDeps
): Promise<ParcelBacklogResult> {
  const sendAlert = deps?.sendAlert !== undefined ? deps.sendAlert : sendSecurityAlert;

  const trackingThresholdMs = nowMs - TWO_HOURS_MS;
  const trackSnap = await db
    .collectionGroup('Shipments')
    .where('tracking_next_at', '<=', trackingThresholdMs)
    .count()
    .get();
  const trackingBacklog = trackSnap.data().count;

  const purgeSnap = await db
    .collectionGroup('WaybillIssues')
    .where('recipient_purge_at', '<=', nowMs)
    .count()
    .get();
  const purgeBacklog = purgeSnap.data().count;

  if (trackingBacklog <= TRACKING_BACKLOG_THRESHOLD && purgeBacklog <= PURGE_BACKLOG_THRESHOLD) {
    return {
      checked: true,
      alerted: false,
      trackingBacklog,
      purgeBacklog,
    };
  }

  const todayKst = toKstDateString(new Date(nowMs));
  const metricRef = db.collection('AdminMetrics').doc('parcel_tracking');

  const shouldAlert = await db.runTransaction(async (tx: any) => {
    const snap = await tx.get(metricRef);
    const data = snap && snap.exists ? snap.data() : null;
    if (data && data.alerted_kst_date === todayKst) {
      return false;
    }
    tx.set(
      metricRef,
      {
        tracking_backlog: trackingBacklog,
        purge_backlog: purgeBacklog,
        alerted_kst_date: todayKst,
        updated_at: nowMs,
      },
      { merge: true }
    );
    return true;
  });

  if (shouldAlert) {
    const alertMessage = `[parcel] 추적 적체: 추적 지연 ${trackingBacklog}건, 파기 지연 ${purgeBacklog}건`;
    await sendAlert(alertMessage);
  }

  return {
    checked: true,
    alerted: shouldAlert,
    trackingBacklog,
    purgeBacklog,
  };
}
