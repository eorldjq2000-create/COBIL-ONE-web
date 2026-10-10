import { FieldValue } from 'firebase-admin/firestore';
import { toKstYearMonth, toKstDate, type DateLike } from '@/lib/kst';
import { usageMonthId } from '@/lib/usage/usageFeatures';
import { usageMonthlyRef } from '@/services/usage/usageMonthly';
import { type WaybillRecord, type TrackingStatus } from '@/lib/logistics/waybill/waybill';
import { summarizeTrackingStatus } from '@/lib/logistics/waybill/apiAdapter';
import { nextTrackingAt } from '@/lib/logistics/waybill/trackingSchedule';

export interface TrackingMergeResultItem {
  tracking_number: string;
  status: TrackingStatus;
  status_text?: string;
  checked_at?: Date | number;
}

export interface MergeTrackingInTxParams {
  cc: string;
  shipmentId: string;
  results: TrackingMergeResultItem[];
  nowMs: number;
}

export interface MergeTrackingResult {
  notFound?: boolean;
  waybills: (WaybillRecord & { tracked_month?: string })[];
  tracking_status: TrackingStatus;
  newlyTracked: number;
}

export async function mergeTrackingInTx(
  tx: any,
  db: any,
  params: MergeTrackingInTxParams
): Promise<MergeTrackingResult> {
  const { cc, shipmentId, results, nowMs } = params;
  const shipmentRef = db.collection('Companies').doc(cc).collection('Shipments').doc(shipmentId);

  const shipSnap = await tx.get(shipmentRef);
  if (!shipSnap?.exists) {
    return {
      notFound: true,
      waybills: [],
      tracking_status: 'UNKNOWN' as TrackingStatus,
      newlyTracked: 0,
    };
  }
  const shipData = shipSnap.data() || {};

  const existingWaybills: (WaybillRecord & { tracked_month?: string })[] = Array.isArray(shipData.waybills)
    ? shipData.waybills
    : [];

  const resultMap = new Map<string, TrackingMergeResultItem>();
  for (const r of results) {
    resultMap.set(r.tracking_number, r);
  }

  const currentMonthKst = toKstYearMonth(new Date(nowMs));
  const checkedAtDate = new Date(nowMs);
  let newlyTracked = 0;

  const nextWaybills: (WaybillRecord & { tracked_month?: string })[] = [];
  for (const wb of existingWaybills) {
    const res = resultMap.get(wb.tracking_number);
    if (!res) {
      nextWaybills.push(wb);
      continue;
    }

    if (wb.tracked_month !== currentMonthKst) {
      newlyTracked++;
    }

    const isUnknown = res.status === 'UNKNOWN';
    const targetStatus: TrackingStatus = isUnknown ? (wb.status ?? 'UNKNOWN') : res.status;
    const targetStatusText: string = isUnknown
      ? (wb.status_text ?? res.status_text ?? '')
      : (res.status_text ?? wb.status_text ?? '');

    nextWaybills.push({
      ...wb,
      status: targetStatus,
      status_text: targetStatusText,
      checked_at: checkedAtDate,
      tracked_month: currentMonthKst,
    });
  }

  const summaryTrackingStatus = summarizeTrackingStatus(nextWaybills);

  const times = nextWaybills
    .map((w) => {
      const d = toKstDate(w.added_at as DateLike);
      return d ? d.getTime() : 0;
    })
    .filter((t) => t > 0);
  const firstIssuedAtMs = times.length > 0 ? Math.min(...times) : null;
  const waybillStatuses = nextWaybills.map((w) => w.status).filter(Boolean) as TrackingStatus[];
  const trackingNextAt = nextTrackingAt({
    firstIssuedAtMs,
    shipmentStatus: shipData.status ?? null,
    waybillStatuses,
    nowMs,
  });

  const shipmentUpdates: Record<string, any> = {
    waybills: nextWaybills,
    tracking_status: summaryTrackingStatus,
    tracking_checked_at: checkedAtDate,
    tracking_source: 'api',
    tracking_next_at: trackingNextAt ?? null,
  };
  tx.update(shipmentRef, shipmentUpdates);

  if (newlyTracked > 0) {
    const monthId = usageMonthId(new Date(nowMs));
    const monthRef = usageMonthlyRef(db, cc, monthId);
    tx.set(
      monthRef,
      {
        parcel_tracking: {
          count: FieldValue.increment(newlyTracked),
        },
      },
      { merge: true }
    );
  }

  return {
    waybills: nextWaybills,
    tracking_status: summaryTrackingStatus,
    newlyTracked,
  };
}
