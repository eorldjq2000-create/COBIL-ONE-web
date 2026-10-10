import { withItemTimeout } from './stageTypes';
import { applyCancelOutcome } from '../parcelCancelApply';
import { notifyOrphanGiveUp } from './parcelCronAlerts';
import { buildProviderContext } from '@/lib/logistics/issue/providerContext.server';
import { selectIssuer, type WaybillIssuer, type ProviderCredentialContext } from '@/lib/logistics/issue/issuer';

const LEASE_DURATION_MS = 15 * 60 * 1000;
const ONE_HOUR_MS = 60 * 60 * 1000;

export interface OrphanCancelDeps {
  buildProviderContext?: typeof buildProviderContext;
  selectIssuer?: typeof selectIssuer;
  applyCancelOutcome?: typeof applyCancelOutcome;
  notifyOrphanGiveUp?: typeof notifyOrphanGiveUp;
  issuer?: WaybillIssuer;
  providerCtx?: ProviderCredentialContext;
}

export interface CancelOrphanParams {
  cc: string;
  issueId: string;
  nowMs: number;
  deadlineMs: number;
}

export async function cancelOrphan(
  db: any,
  params: CancelOrphanParams,
  deps?: OrphanCancelDeps
): Promise<'CANCELED' | 'RETRY' | 'GIVE_UP' | 'SKIPPED'> {
  const { cc, issueId, nowMs, deadlineMs } = params;
  const issueRef = db.collection('Companies').doc(cc).collection('WaybillIssues').doc(issueId);

  const lease = await db.runTransaction(async (tx: any) => {
    const snap = await tx.get(issueRef);
    if (!snap.exists) return null;
    const data = snap.data() || {};
    if (data.state !== 'ORPHAN') return null;
    if (typeof data.recover_next_at !== 'number' || data.recover_next_at > nowMs) return null;

    tx.update(issueRef, {
      recover_next_at: nowMs + LEASE_DURATION_MS,
    });
    return { ...data, id: snap.id };
  });

  if (!lease) {
    return 'SKIPPED';
  }

  let issuer = deps?.issuer;
  let pCtx = deps?.providerCtx;

  if (!issuer || !pCtx) {
    const contractSnap = await db.collection('Companies').doc(cc).collection('CarrierContracts').doc(lease.carrier_code).get();
    const contractDoc = contractSnap.exists ? contractSnap.data() : {};
    const contextBuilder = deps?.buildProviderContext || buildProviderContext;
    const built = await contextBuilder(db, cc, contractDoc, { nowMs });
    if (built.mode === 'off' || !built.ctx) {
      return handleFailure(db, issueRef, cc, issueId, nowMs, deps);
    }
    pCtx = pCtx || built.ctx;
    const globalApisSnap = await db.collection('system_config').doc('global_apis').get();
    const globalApis = globalApisSnap && globalApisSnap.exists ? globalApisSnap.data() : null;
    const issuerSelector = deps?.selectIssuer || selectIssuer;
    const selectedIssuer = issuerSelector(built.mode, contractDoc.issuer, {
      goodsflow_api_key: globalApis?.goodsflow_api_key,
      epost_service_key: globalApis?.epost_service_key,
    });
    if (!selectedIssuer) {
      return handleFailure(db, issueRef, cc, issueId, nowMs, deps);
    }
    issuer = selectedIssuer;
  }

  if (!issuer || !pCtx) {
    return handleFailure(db, issueRef, cc, issueId, nowMs, deps);
  }

  let issueRefVal = lease.issue_ref;
  if (!issueRefVal) {
    const remainingMs = deadlineMs - Date.now();
    const lookupTimeoutRes = await withItemTimeout(
      issuer.lookup(lease.vendor_order_no, pCtx),
      remainingMs
    );
    if (!lookupTimeoutRes.ok) {
      return handleFailure(db, issueRef, cc, issueId, nowMs, deps);
    }
    const lookupRes = lookupTimeoutRes.value;
    if (lookupRes.ok === true) {
      issueRefVal = lookupRes.issueRef;
    } else if (lookupRes.ok === false && (lookupRes.code === 'NOT_FOUND' || lookupRes.code === 'CANCELED')) {
      return executeCancel(db, cc, issueId, nowMs, deps);
    } else {
      return handleFailure(db, issueRef, cc, issueId, nowMs, deps);
    }
  }

  const remainingMs = deadlineMs - Date.now();
  const cancelTimeoutRes = await withItemTimeout(
    issuer.cancel(issueRefVal, pCtx, nowMs),
    remainingMs
  );
  if (!cancelTimeoutRes.ok) {
    return handleFailure(db, issueRef, cc, issueId, nowMs, deps);
  }
  const cancelRes = cancelTimeoutRes.value;
  if (cancelRes.ok === true) {
    return executeCancel(db, cc, issueId, nowMs, deps);
  }

  return handleFailure(db, issueRef, cc, issueId, nowMs, deps);
}

async function executeCancel(
  db: any,
  cc: string,
  issueId: string,
  nowMs: number,
  deps?: OrphanCancelDeps
): Promise<'CANCELED' | 'SKIPPED'> {
  const cancelApply = deps?.applyCancelOutcome || applyCancelOutcome;
  const actor = { uid: 'system:parcel-cron', company_code: cc };
  const res = await cancelApply(db, actor, {
    cc,
    issueId,
    outcome: 'CANCELED',
    nowMs,
    transitionActor: 'CRON',
  });
  if (res.transitioned) {
    return 'CANCELED';
  }
  return 'SKIPPED';
}

async function handleFailure(
  db: any,
  issueRef: any,
  cc: string,
  issueId: string,
  nowMs: number,
  deps?: OrphanCancelDeps
): Promise<'RETRY' | 'GIVE_UP' | 'SKIPPED'> {
  let outcome: 'RETRY' | 'GIVE_UP' | 'SKIPPED' = 'SKIPPED';
  let shouldNotifyGiveUp = false;
  let trackingNo: string | undefined;

  await db.runTransaction(async (tx: any) => {
    const snap = await tx.get(issueRef);
    if (!snap.exists) return;
    const data = snap.data() || {};
    if (data.state !== 'ORPHAN') {
      outcome = 'SKIPPED';
      return;
    }
    trackingNo = data.tracking_number;
    const nextAttempts = (data.orphan_attempts || 0) + 1;
    const updates: Record<string, any> = {
      orphan_attempts: nextAttempts,
    };

    if (nextAttempts >= 5) {
      updates.recover_next_at = null;
      if (!data.orphan_giveup_alert_sent_at) {
        updates.orphan_giveup_alert_sent_at = nowMs;
        shouldNotifyGiveUp = true;
      }
      outcome = 'GIVE_UP';
    } else {
      updates.recover_next_at = nowMs + ONE_HOUR_MS;
      outcome = 'RETRY';
    }

    tx.update(issueRef, updates);
  });

  if (shouldNotifyGiveUp) {
    const notifier = deps?.notifyOrphanGiveUp || notifyOrphanGiveUp;
    await notifier(cc, issueId, trackingNo);
  }

  return outcome;
}
