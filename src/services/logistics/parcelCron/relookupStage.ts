import type { StageContext, StageResult } from './stageTypes';
import { withItemTimeout } from './stageTypes';
import { cancelOrphan } from './orphanCancel';
import { notifyOrphanFound } from './parcelCronAlerts';
import { buildProviderContext } from '@/lib/logistics/issue/providerContext.server';
import { selectIssuer, type WaybillIssuer, type ProviderCredentialContext } from '@/lib/logistics/issue/issuer';
import { planTransition } from '../parcelIssueTransitions';
import { normalizeTrackingNo } from '@/lib/logistics/waybill/waybill';

const STAGE_LIMIT = 20;
const LEASE_DURATION_MS = 15 * 60 * 1000;
const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

export interface RelookupStageDeps {
  buildProviderContext?: typeof buildProviderContext;
  selectIssuer?: typeof selectIssuer;
  notifyOrphanFound?: typeof notifyOrphanFound;
  cancelOrphan?: typeof cancelOrphan;
  issuer?: WaybillIssuer;
  providerCtx?: ProviderCredentialContext;
}

async function resolveProvider(ctx: StageContext, cc: string, carrierCode: string, deps?: RelookupStageDeps) {
  if (deps?.issuer && deps?.providerCtx) return { issuer: deps.issuer, pCtx: deps.providerCtx };
  const contractSnap = await ctx.db.collection('Companies').doc(cc).collection('CarrierContracts').doc(carrierCode).get();
  const contractDoc = contractSnap.exists ? contractSnap.data() : {};
  const built = await (deps?.buildProviderContext || buildProviderContext)(ctx.db, cc, contractDoc, { nowMs: ctx.nowMs });
  if (built.mode === 'off' || !built.ctx) return null;
  const globalApisSnap = await ctx.db.collection('system_config').doc('global_apis').get();
  const globalApis = globalApisSnap?.exists ? globalApisSnap.data() : null;
  const issuer = deps?.issuer || (deps?.selectIssuer || selectIssuer)(built.mode, contractDoc.issuer, {
    goodsflow_api_key: globalApis?.goodsflow_api_key,
    epost_service_key: globalApis?.epost_service_key,
  });
  if (!issuer) return null;
  return { issuer, pCtx: deps?.providerCtx || built.ctx };
}

async function handleRelookupRetry(db: any, issueDocRef: any, lease: any, nowMs: number): Promise<boolean> {
  return db.runTransaction(async (tx: any) => {
    const snap = await tx.get(issueDocRef);
    if (!snap.exists) return false;
    const fresh = snap.data() || {};
    if (fresh.state !== 'FAILED' || fresh.relookup_at !== lease.leasedRelookupAt) return false;
    const failureTime = typeof fresh.finalized_at === 'number' ? fresh.finalized_at : (lease.finalized_at || 0);
    const isPast24h = (nowMs - failureTime) >= TWENTY_FOUR_HOURS_MS;
    tx.update(issueDocRef, { relookup_at: isPast24h ? null : nowMs + TWO_HOURS_MS });
    return true;
  });
}

export async function runRelookupStage(ctx: StageContext, deps?: RelookupStageDeps): Promise<StageResult> {
  let processed = 0;
  let skipped = 0;
  let aProcessedCount = 0;
  const aProcessedIds = new Set<string>();

  const aSnap = await ctx.db.collectionGroup('WaybillIssues')
    .where('relookup_at', '<=', ctx.nowMs).orderBy('relookup_at').limit(STAGE_LIMIT).get();

  for (const doc of aSnap?.docs || []) {
    if (ctx.deadlineMs - Date.now() < 1000) break;
    const issueDocRef = doc.ref;
    const companyDoc = issueDocRef?.parent?.parent;
    if (!companyDoc || issueDocRef?.parent?.id !== 'WaybillIssues' || companyDoc?.parent?.id !== 'Companies') {
      skipped++;
      continue;
    }
    const cc = companyDoc.id;

    const lease = await ctx.db.runTransaction(async (tx: any) => {
      const snap = await tx.get(issueDocRef);
      if (!snap.exists) return null;
      const data = snap.data() || {};
      if (data.state !== 'FAILED' || data.was_unknown !== true) return null;
      if (typeof data.relookup_at !== 'number' || data.relookup_at > ctx.nowMs) return null;
      const leasedRelookupAt = ctx.nowMs + LEASE_DURATION_MS;
      tx.update(issueDocRef, { relookup_at: leasedRelookupAt });
      return { ...data, id: snap.id, leasedRelookupAt };
    });

    if (!lease) { skipped++; continue; }

    const provider = await resolveProvider(ctx, cc, lease.carrier_code, deps);
    if (!provider) {
      if (await handleRelookupRetry(ctx.db, issueDocRef, lease, ctx.nowMs)) { processed++; aProcessedCount++; aProcessedIds.add(doc.id); } else { skipped++; }
      continue;
    }

    const remainingMs = ctx.deadlineMs - Date.now();
    const lookupTimeoutRes = await withItemTimeout(provider.issuer.lookup(lease.vendor_order_no, provider.pCtx), remainingMs);
    if (!lookupTimeoutRes.ok) {
      if (await handleRelookupRetry(ctx.db, issueDocRef, lease, ctx.nowMs)) { processed++; aProcessedCount++; aProcessedIds.add(doc.id); } else { skipped++; }
      continue;
    }

    const lookupRes = lookupTimeoutRes.value;
    if (lookupRes.ok === true) {
      const normTracking = normalizeTrackingNo(lookupRes.trackingNumber) || lookupRes.trackingNumber;
      let shouldNotifyFound = false;

      const txOk = await ctx.db.runTransaction(async (tx: any) => {
        const snap = await tx.get(issueDocRef);
        if (!snap.exists) return false;
        const fresh = snap.data() || {};
        if (fresh.state !== 'FAILED' || fresh.relookup_at !== lease.leasedRelookupAt) return false;

        const shipRef = ctx.db.collection('Companies').doc(cc).collection('Shipments').doc(fresh.shipment_id);
        const contractRef = ctx.db.collection('Companies').doc(cc).collection('CarrierContracts').doc(fresh.carrier_code);
        const [shipSnap, contractSnap] = await Promise.all([tx.get(shipRef), tx.get(contractRef)]);
        const shipData = shipSnap.exists ? shipSnap.data() : {};
        const contractDoc = contractSnap.exists ? contractSnap.data() : {};

        const trans = planTransition({
          from: 'FAILED', to: 'ORPHAN',
          counterValues: { in_flight: contractDoc.in_flight || 0, parcel_issue_pending: shipData.parcel_issue_pending || 0 },
          ctx: { actor: 'CRON', was_unknown: true },
        });
        if (!trans.ok) return false;

        tx.set(contractRef, { in_flight: trans.next.in_flight }, { merge: true });
        tx.set(shipRef, { parcel_issue_pending: trans.next.parcel_issue_pending }, { merge: true });
        tx.set(issueDocRef, {
          state: 'ORPHAN', tracking_number: normTracking, issue_ref: lookupRes.issueRef,
          orphan_attempts: 0, recover_next_at: ctx.nowMs, relookup_at: null, orphan_found_alert_sent_at: ctx.nowMs,
        }, { merge: true });
        shouldNotifyFound = true;
        return true;
      });

      if (txOk) {
        processed++; aProcessedCount++; aProcessedIds.add(doc.id);
        if (shouldNotifyFound) await (deps?.notifyOrphanFound || notifyOrphanFound)(cc, doc.id, normTracking);
      } else { skipped++; }
    } else {
      if (await handleRelookupRetry(ctx.db, issueDocRef, lease, ctx.nowMs)) { processed++; aProcessedCount++; aProcessedIds.add(doc.id); } else { skipped++; }
    }
  }

  const bLimit = STAGE_LIMIT - aProcessedCount;
  if (bLimit > 0) {
    const orphanSnap = await ctx.db.collectionGroup('WaybillIssues')
      .where('state', '==', 'ORPHAN').where('recover_next_at', '<=', ctx.nowMs)
      .orderBy('recover_next_at').limit(bLimit).get();

    for (const doc of orphanSnap?.docs || []) {
      if (ctx.deadlineMs - Date.now() < 1000) break;
      if (aProcessedIds.has(doc.id)) continue;
      const cc = doc.ref?.parent?.parent?.id;
      if (!cc || doc.ref?.parent?.id !== 'WaybillIssues') { skipped++; continue; }
      const cancelFn = deps?.cancelOrphan || cancelOrphan;
      const res = await cancelFn(ctx.db, { cc, issueId: doc.id, nowMs: ctx.nowMs, deadlineMs: ctx.deadlineMs }, deps);
      if (res === 'SKIPPED') skipped++; else processed++;
    }
  }

  return { stage: 'relookup', ok: true, processed, skipped };
}
