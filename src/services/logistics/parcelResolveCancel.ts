import { buildProviderContext } from '@/lib/logistics/issue/providerContext.server';
import {
  selectIssuer,
  type GlobalKeys,
  type WaybillIssuer,
  type ProviderCredentialContext,
} from '@/lib/logistics/issue/issuer';
import { applyCancelOutcome } from './parcelCancelApply';
import type { ResolveIssueDeps, ResolveIssueResult } from './parcelResolveSteps';

export interface ResolveCancelPendingTarget {
  cc: string;
  issueId?: string;
  issue: any;
  issuer?: WaybillIssuer | null;
  ctx?: ProviderCredentialContext | null;
  nowMs: number;
}

export async function resolveCancelPending(
  db: any,
  actor: any,
  target: ResolveCancelPendingTarget,
  deps?: ResolveIssueDeps
): Promise<ResolveIssueResult> {
  const { cc, issue, nowMs } = target;
  const issueId = target.issueId || issue.id || issue.issue_id;

  let issuer = target.issuer;
  let ctx = target.ctx;

  if (!issuer || !ctx) {
    const contractRef = db.collection('Companies').doc(cc).collection('CarrierContracts').doc(issue.carrier_code);
    const contractSnap = await contractRef.get();
    const contractDoc = contractSnap.exists ? contractSnap.data() : {};

    const pCtx = await buildProviderContext(db, cc, contractDoc, { env: deps?.env, nowMs });
    const selectFn = deps?.selectIssuerFn ?? selectIssuer;
    const keys: GlobalKeys = {
      epost_service_key: pCtx.ctx?.contract?.issuer === 'epost' ? pCtx.ctx.serviceKey : undefined,
      goodsflow_api_key: pCtx.ctx?.contract?.issuer === 'goodsflow' ? pCtx.ctx.serviceKey : undefined,
    };
    issuer = pCtx.ctx && pCtx.mode !== 'off' ? selectFn(pCtx.mode, pCtx.ctx.contract.issuer, keys) : null;
    ctx = pCtx.ctx;
  }

  if (!issuer || !ctx) {
    return { status: 200, body: { state: 'CANCEL_PENDING' } };
  }

  let lookupRes: any;
  try {
    const vendorOrderNo = issue.vendor_order_no;
    lookupRes = await issuer.lookup(vendorOrderNo, ctx);
  } catch {
    lookupRes = { ok: 'unknown', code: 'LOOKUP_FAILED' };
  }

  if (lookupRes.ok === true) {
    const outcome = await applyCancelOutcome(db, actor, {
      cc,
      issueId,
      outcome: 'ALIVE',
      nowMs,
      transitionActor: 'RESOLVE',
    });
    return {
      status: 200,
      body: {
        state: 'ISSUED',
        ...(outcome.tracking_number ? { tracking_number: outcome.tracking_number } : {}),
      },
    };
  }

  if (lookupRes.code === 'CANCELED') {
    await applyCancelOutcome(db, actor, {
      cc,
      issueId,
      outcome: 'CANCELED',
      nowMs,
      transitionActor: 'RESOLVE',
    });
    return {
      status: 200,
      body: {
        state: 'CANCELED',
      },
    };
  }

  const cancelReqAt = typeof issue.cancel_requested_at === 'number'
    ? issue.cancel_requested_at
    : Number(issue.cancel_requested_at || 0);
  const finalityMs = (issuer.finalityMinutes ?? 120) * 60000;

  if (lookupRes.code === 'NOT_FOUND' && nowMs - cancelReqAt >= finalityMs) {
    await applyCancelOutcome(db, actor, {
      cc,
      issueId,
      outcome: 'CANCELED',
      nowMs,
      transitionActor: 'RESOLVE',
    });
    return {
      status: 200,
      body: {
        state: 'CANCELED',
      },
    };
  }

  return {
    status: 200,
    body: {
      state: 'CANCEL_PENDING',
    },
  };
}
