import type { StageContext, StageResult } from './stageTypes';
import { withItemTimeout } from './stageTypes';
import { resolveIssue, type ResolveIssueDeps } from '../parcelResolve';
import { notifyManualRequired } from './parcelCronAlerts';

const RECOVER_LIMIT = 20;
const CONCURRENCY = 4;
const LEASE_DURATION_MS = 15 * 60 * 1000; // 15분
const ONE_HOUR_MS = 60 * 60 * 1000;
const TEN_MINUTES_MS = 10 * 60 * 1000;

const TERMINAL_STATES = new Set(['ISSUED', 'FAILED', 'CANCELED', 'ORPHAN_ACKED']);
const TARGET_STATES = ['PENDING', 'UNKNOWN', 'CANCEL_PENDING'];

interface ProcessOutcome {
  processed: boolean;
  skipped: boolean;
}

async function runConcurrent<T>(items: T[], limit: number, workerFn: (item: T) => Promise<void>): Promise<void> {
  if (items.length === 0) return;
  let idx = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (idx < items.length) {
      const cur = idx++;
      await workerFn(items[cur]);
    }
  });
  await Promise.all(workers);
}

export async function runRecoverStage(
  ctx: StageContext,
  deps?: ResolveIssueDeps
): Promise<StageResult> {
  let processed = 0;
  let skipped = 0;

  try {
    const snap = await ctx.db
      .collectionGroup('WaybillIssues')
      .where('state', 'in', TARGET_STATES)
      .where('recover_next_at', '<=', ctx.nowMs)
      .orderBy('recover_next_at')
      .limit(RECOVER_LIMIT)
      .get();

    if (!snap?.docs || snap.docs.length === 0) {
      return { stage: 'recover', ok: true, processed: 0, skipped: 0 };
    }

    await runConcurrent(snap.docs, CONCURRENCY, async (doc: any) => {
      const outcome = await processIssueDoc(doc, ctx, deps);
      if (outcome.processed) processed++;
      if (outcome.skipped) skipped++;
    });

    return { stage: 'recover', ok: true, processed, skipped };
  } catch (err: any) {
    return {
      stage: 'recover',
      ok: false,
      processed,
      skipped,
      code: err?.code || 'RECOVER_STAGE_ERROR',
    };
  }
}

async function processIssueDoc(
  doc: any,
  ctx: StageContext,
  deps?: ResolveIssueDeps
): Promise<ProcessOutcome> {
  const issueDocRef = doc.ref;
  const issueId = doc.id;
  const companyDoc = issueDocRef?.parent?.parent;

  if (!companyDoc || issueDocRef?.parent?.id !== 'WaybillIssues' || companyDoc?.parent?.id !== 'Companies') {
    return { processed: false, skipped: true };
  }
  const cc = companyDoc.id;

  const lease = await ctx.db.runTransaction(async (tx: any) => {
    const freshSnap = await tx.get(issueDocRef);
    if (!freshSnap.exists) return null;
    const data = freshSnap.data();

    if (!TARGET_STATES.includes(data.state) && data.state !== 'ORPHAN') return null;
    if (typeof data.recover_next_at !== 'number' || data.recover_next_at > ctx.nowMs) return null;

    tx.update(issueDocRef, {
      recover_next_at: ctx.nowMs + LEASE_DURATION_MS,
    });
    return { ...data, id: freshSnap.id };
  });

  if (!lease) {
    return { processed: false, skipped: true };
  }

  if (lease.state === 'ORPHAN') {
    await issueDocRef.update({
      recover_next_at: ctx.nowMs + ONE_HOUR_MS,
    });
    return { processed: true, skipped: false };
  }

  const remainingMs = ctx.deadlineMs - Date.now();
  const actor = { uid: 'system:parcel-cron', company_code: cc };

  const timeoutRes = await withItemTimeout(
    resolveIssue(ctx.db, actor, { cc, issueId, nowMs: ctx.nowMs }, deps),
    remainingMs
  );

  if (!timeoutRes.ok && timeoutRes.code === 'TIMEOUT') {
    await issueDocRef.update({ recover_next_at: ctx.nowMs });
    return { processed: false, skipped: true };
  }

  const body = timeoutRes.ok ? timeoutRes.value.body : undefined;
  const finalState = body?.state;

  if (body?.manual_required) {
    let shouldNotify = false;
    let trackingNo: string | undefined;
    await ctx.db.runTransaction(async (tx: any) => {
      const freshSnap = await tx.get(issueDocRef);
      if (!freshSnap.exists) return;
      const data = freshSnap.data() || {};
      trackingNo = data.tracking_number;
      const updates: Record<string, any> = {
        recover_next_at: null,
      };
      if (!data.manual_alert_sent_at) {
        updates.manual_alert_sent_at = ctx.nowMs;
        shouldNotify = true;
      }
      tx.update(issueDocRef, updates);
    });

    if (shouldNotify) {
      await notifyManualRequired(cc, issueId, trackingNo);
    }
    return { processed: true, skipped: false };
  }

  let nextRecoverAt: number | null;
  if (body?.code === 'PARCEL_PROVIDER_OFF') {
    nextRecoverAt = ctx.nowMs + ONE_HOUR_MS;
  } else if (finalState && TERMINAL_STATES.has(finalState)) {
    nextRecoverAt = null;
  } else {
    nextRecoverAt = ctx.nowMs + TEN_MINUTES_MS;
  }

  await issueDocRef.update({
    recover_next_at: nextRecoverAt,
  });

  return { processed: true, skipped: false };
}
