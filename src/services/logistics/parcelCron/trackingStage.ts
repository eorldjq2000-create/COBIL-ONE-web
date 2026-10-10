import type { StageContext, StageResult } from './stageTypes';
import { withItemTimeout } from './stageTypes';
import { selectAdapter, type WaybillAdapter } from '@/lib/logistics/waybill/adapter';
import { createTaekbaeNetAdapter } from '@/lib/logistics/waybill/apiAdapter';
import { mergeTrackingInTx, type TrackingMergeResultItem } from '../trackingMerge';
import { nextTrackingAt } from '@/lib/logistics/waybill/trackingSchedule';
import { toKstDate, type DateLike } from '@/lib/kst';
import type { TrackingStatus, WaybillRecord } from '@/lib/logistics/waybill/waybill';

const TRACKING_LIMIT = 40;
const LEASE_DURATION_MS = 15 * 60 * 1000;
const ONE_HOUR_MS = 60 * 60 * 1000;
const TERMINAL_STATUSES = new Set<string>(['DELIVERED', 'RETURNED']);

export interface TrackingStageDeps {
  adapter?: WaybillAdapter;
}

export async function runTrackingStage(
  ctx: StageContext,
  deps?: TrackingStageDeps
): Promise<StageResult> {
  const snap = await ctx.db
    .collectionGroup('Shipments')
    .where('tracking_next_at', '<=', ctx.nowMs)
    .orderBy('tracking_next_at')
    .limit(TRACKING_LIMIT)
    .get();

  const docs = snap && snap.docs ? snap.docs : [];
  if (docs.length === 0) {
    return { stage: 'tracking', ok: true, processed: 0, skipped: 0 };
  }

  const cfgSnap = await ctx.db.collection('system_config').doc('global_apis').get();
  const configData = cfgSnap && cfgSnap.exists ? cfgSnap.data() : null;
  const rawKey =
    typeof configData?.tracking_api_key === 'string'
      ? configData.tracking_api_key
      : typeof configData?.apiKey === 'string'
      ? configData.apiKey
      : '';

  const adapter =
    deps?.adapter !== undefined
      ? deps.adapter
      : selectAdapter(configData, createTaekbaeNetAdapter(rawKey));
  if (adapter.mode === 'manual') {
    return { stage: 'tracking', ok: true, processed: 0, skipped: docs.length };
  }

  let processed = 0;
  let skipped = 0;

  for (let i = 0; i < docs.length; i++) {
    const remainingMs = ctx.deadlineMs - Date.now();
    if (remainingMs < 1000) {
      skipped += docs.length - i;
      break;
    }

    const doc = docs[i];
    const shipmentRef = doc.ref;
    const companyDoc = shipmentRef?.parent?.parent;
    if (!companyDoc || shipmentRef?.parent?.id !== 'Shipments' || companyDoc?.parent?.id !== 'Companies') {
      skipped++;
      continue;
    }
    const cc = companyDoc.id;
    const shipmentId = doc.id;

    // 1. 리스 트랜잭션
    const lease = await ctx.db.runTransaction(async (tx: any) => {
      const freshSnap = await tx.get(shipmentRef);
      if (!freshSnap || !freshSnap.exists) return null;
      const data = freshSnap.data();
      if (typeof data.tracking_next_at !== 'number' || data.tracking_next_at > ctx.nowMs) {
        return null;
      }
      tx.update(shipmentRef, {
        tracking_next_at: ctx.nowMs + LEASE_DURATION_MS,
      });
      return data;
    });

    if (!lease) {
      skipped++;
      continue;
    }

    // 2. 종료 상태가 아닌 송장 추적 (트랜잭션 밖, 항목마다 withItemTimeout)
    const waybills: WaybillRecord[] = Array.isArray(lease.waybills) ? lease.waybills : [];
    const nonTerminalWaybills = waybills.filter(
      (wb) => !wb.status || !TERMINAL_STATUSES.has(wb.status)
    );

    const results: TrackingMergeResultItem[] = [];
    for (const wb of nonTerminalWaybills) {
      const itemRemainingMs = ctx.deadlineMs - Date.now();
      if (itemRemainingMs <= 0) {
        break;
      }
      try {
        const trackRes = await withItemTimeout(adapter.track(wb), itemRemainingMs);
        if (trackRes.ok && trackRes.value && trackRes.value.status && trackRes.value.status !== 'UNKNOWN') {
          results.push({
            tracking_number: wb.tracking_number,
            status: trackRes.value.status,
            status_text: trackRes.value.status_text,
            checked_at: ctx.nowMs,
          });
        }
      } catch {
        // network or adapter error
      }
    }

    // 3. 상태 반영 또는 실패 처리
    if (results.length > 0) {
      // 한 건이라도 상태를 얻었으면
      await ctx.db.runTransaction(async (tx: any) => {
        await mergeTrackingInTx(tx, ctx.db, {
          cc,
          shipmentId,
          results,
          nowMs: ctx.nowMs,
        });
        tx.update(shipmentRef, {
          tracking_fail_count: 0,
        });
      });
      processed++;
    } else if (nonTerminalWaybills.length === 0) {
      // 모든 송장이 이미 종료 상태
      await ctx.db.runTransaction(async (tx: any) => {
        tx.update(shipmentRef, {
          tracking_next_at: null,
          tracking_fail_count: 0,
        });
      });
      processed++;
    } else {
      // 전부 실패·시간 초과
      await ctx.db.runTransaction(async (tx: any) => {
        const freshSnap = await tx.get(shipmentRef);
        if (!freshSnap || !freshSnap.exists) return;
        const data = freshSnap.data();
        const currentFail = typeof data.tracking_fail_count === 'number' ? data.tracking_fail_count : 0;
        const nextFail = currentFail + 1;

        if (nextFail <= 3) {
          tx.update(shipmentRef, {
            tracking_fail_count: nextFail,
            tracking_next_at: ctx.nowMs + ONE_HOUR_MS,
          });
        } else {
          const times = (Array.isArray(data.waybills) ? data.waybills : [])
            .map((w: any) => {
              const d = toKstDate(w.added_at as DateLike);
              return d ? d.getTime() : 0;
            })
            .filter((t: number) => t > 0);
          const firstIssuedAtMs = times.length > 0 ? Math.min(...times) : null;
          const waybillStatuses = (Array.isArray(data.waybills) ? data.waybills : [])
            .map((w: any) => w.status)
            .filter(Boolean) as TrackingStatus[];

          const scheduledAt = nextTrackingAt({
            firstIssuedAtMs,
            shipmentStatus: data.status !== undefined ? data.status : null,
            waybillStatuses,
            nowMs: ctx.nowMs,
          });

          tx.update(shipmentRef, {
            tracking_fail_count: 0,
            tracking_next_at: scheduledAt !== null ? scheduledAt : null,
          });
        }
      });
      processed++;
    }
  }

  return {
    stage: 'tracking',
    ok: true,
    processed,
    skipped,
  };
}
