import { applyCancelOutcome } from './parcelCancelApply';
import type { WaybillIssuer, ProviderCredentialContext } from '@/lib/logistics/issue/issuer';
import type { ResolveIssueResult } from './parcelResolveSteps';

export interface ResolveCancelPendingTarget {
  cc: string;
  issueId: string;
  issue: any;
  issuer: WaybillIssuer;
  ctx: ProviderCredentialContext;
  nowMs: number;
}

export async function resolveCancelPending(
  db: any,
  actor: any,
  target: ResolveCancelPendingTarget
): Promise<ResolveIssueResult> {
  const { cc, issueId, issue, issuer, ctx, nowMs } = target;

  const isCronActor = typeof actor?.uid === 'string' && (actor.uid.includes('cron') || actor.uid.startsWith('system:'));
  if (isCronActor && typeof issue.cancel_requested_at === 'number' && nowMs - issue.cancel_requested_at < 120000) {
    return {
      status: 202,
      body: {
        state: issue.state,
        code: 'IN_PROGRESS',
      },
    };
  }

  let lookupRes: any;
  try {
    lookupRes = await issuer.lookup(issue.vendor_order_no, ctx);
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
        state: outcome.state,
        ...(outcome.tracking_number ? { tracking_number: outcome.tracking_number } : {}),
      },
    };
  }

  if (lookupRes.code === 'CANCELED') {
    const outcome = await applyCancelOutcome(db, actor, {
      cc,
      issueId,
      outcome: 'CANCELED',
      nowMs,
      transitionActor: 'RESOLVE',
    });
    return {
      status: 200,
      body: {
        state: outcome.state,
      },
    };
  }

  if (typeof issue.cancel_requested_at !== 'number') {
    return { status: 200, body: { state: issue.state } };
  }

  const finalityMs = issuer.finalityMinutes * 60000;
  if (lookupRes.code === 'NOT_FOUND' && nowMs - issue.cancel_requested_at >= finalityMs) {
    const outcome = await applyCancelOutcome(db, actor, {
      cc,
      issueId,
      outcome: 'CANCELED',
      nowMs,
      transitionActor: 'RESOLVE',
    });
    return {
      status: 200,
      body: {
        state: outcome.state,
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
