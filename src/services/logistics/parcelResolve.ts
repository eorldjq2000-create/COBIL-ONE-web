import { finalizeBox } from './parcelIssueFinalize';
import { handleUnknown, type ResolveIssueDeps, type ResolveIssueResult } from './parcelResolveSteps';
import { resolveCancelPending } from './parcelResolveCancel';
import { buildProviderContext } from '@/lib/logistics/issue/providerContext.server';
import { selectIssuer, type GlobalKeys } from '@/lib/logistics/issue/issuer';
import type { IssueState } from './parcelIssueTransitions';

export type { ResolveIssueDeps, ResolveIssueResult };

export interface ResolveIssueActor {
  uid: string;
  company_code: string;
  [key: string]: unknown;
}

export interface ResolveIssueTarget {
  cc: string;
  issueId: string;
  nowMs: number;
}

export async function resolveIssue(
  db: any,
  actor: ResolveIssueActor,
  target: ResolveIssueTarget,
  deps?: ResolveIssueDeps
): Promise<ResolveIssueResult> {
  const { cc, issueId, nowMs } = target;
  const issueRef = db.collection('Companies').doc(cc).collection('WaybillIssues').doc(issueId);
  const issueSnap = await issueRef.get();
  if (!issueSnap.exists) {
    return { status: 404, body: { error: '발행 건을 찾을 수 없습니다.', code: 'ISSUE_NOT_FOUND' } };
  }
  const issue = issueSnap.data();

  if (['ISSUED', 'FAILED', 'CANCELED', 'ORPHAN', 'ORPHAN_ACKED'].includes(issue.state)) {
    return {
      status: 200,
      body: {
        state: issue.state,
        ...(issue.tracking_number ? { tracking_number: issue.tracking_number } : {}),
        ...(issue.error_code ? { code: issue.error_code } : {}),
      },
    };
  }

  if (issue.state === 'CANCEL_PENDING') {
    const contractRef = db.collection('Companies').doc(cc).collection('CarrierContracts').doc(issue.carrier_code);
    const contractSnap = await contractRef.get();
    const contractDoc = contractSnap.exists ? contractSnap.data() : {};
    const { mode, ctx } = await buildProviderContext(db, cc, contractDoc, { env: deps?.env, nowMs });
    const selectFn = deps?.selectIssuerFn ?? selectIssuer;
    const keys: GlobalKeys = {
      epost_service_key: ctx?.contract?.issuer === 'epost' ? ctx.serviceKey : undefined,
      goodsflow_api_key: ctx?.contract?.issuer === 'goodsflow' ? ctx.serviceKey : undefined,
    };
    const issuer = ctx && mode !== 'off' ? selectFn(mode, ctx.contract.issuer, keys) : null;
    if (!issuer || !ctx || mode === 'off') {
      return { status: 200, body: { state: 'CANCEL_PENDING' } };
    }
    return resolveCancelPending(db, actor, { cc, issueId, issue, issuer, ctx, nowMs });
  }

  if (issue.state === 'PENDING') {
    const createdAtMs = typeof issue.created_at === 'number' ? issue.created_at : Number(issue.created_at || 0);
    if (nowMs - createdAtMs < 120000) {
      return { status: 202, body: { state: 'IN_PROGRESS' } };
    }

    if (!issue.call_started_at) {
      const fin = await finalizeBox(db, actor, {
        cc, issueId,
        result: { ok: false, retryable: false, code: 'NOT_CALLED', message: '업체 호출 전 중단' },
        nowMs, preCall: true,
      });
      return {
        status: 200,
        body: {
          state: fin.state,
          ...(fin.tracking_number ? { tracking_number: fin.tracking_number } : {}),
          ...(fin.error_code ? { code: fin.error_code } : {}),
        },
      };
    }

    const finInterrupted = await finalizeBox(db, actor, {
      cc, issueId, result: { ok: 'unknown', code: 'CALL_INTERRUPTED', message: '호출 중단' }, nowMs,
    });
    if (finInterrupted.state !== 'UNKNOWN') {
      return {
        status: 200,
        body: {
          state: finInterrupted.state,
          ...(finInterrupted.tracking_number ? { tracking_number: finInterrupted.tracking_number } : {}),
          ...(finInterrupted.error_code ? { code: finInterrupted.error_code } : {}),
        },
      };
    }
    const refreshedSnap = await issueRef.get();
    const refreshed = refreshedSnap.exists ? refreshedSnap.data() : { ...issue, state: 'UNKNOWN' };
    return handleUnknown(db, actor, cc, issueId, refreshed, nowMs, deps);
  }

  if (issue.state === 'UNKNOWN') {
    return handleUnknown(db, actor, cc, issueId, issue, nowMs, deps);
  }

  return { status: 200, body: { state: issue.state } };
}
