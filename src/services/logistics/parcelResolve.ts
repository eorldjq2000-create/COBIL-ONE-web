import { finalizeBox } from './parcelIssueFinalize';
import { buildProviderContext } from '@/lib/logistics/issue/providerContext.server';
import { selectIssuer, type GlobalKeys } from '@/lib/logistics/issue/issuer';
import type { IssueState } from './parcelIssueTransitions';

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

export interface ResolveIssueDeps {
  selectIssuerFn?: typeof selectIssuer;
  env?: any;
  [key: string]: unknown;
}

export interface ResolveIssueResult {
  status: number;
  body: {
    state?: IssueState | 'IN_PROGRESS';
    tracking_number?: string;
    manual_required?: boolean;
    code?: string;
    error?: string;
  };
}

async function handleUnknown(
  db: any,
  actor: ResolveIssueActor,
  cc: string,
  issueId: string,
  issueData: any,
  nowMs: number,
  deps?: ResolveIssueDeps
): Promise<ResolveIssueResult> {
  const contractRef = db.collection('Companies').doc(cc).collection('CarrierContracts').doc(issueData.carrier_code);
  const contractSnap = await contractRef.get();
  const contractDoc = contractSnap.exists ? contractSnap.data() : {};

  const { mode, ctx } = await buildProviderContext(db, cc, contractDoc, {
    env: deps?.env,
    nowMs,
  });

  const selectFn = deps?.selectIssuerFn ?? selectIssuer;
  const keys: GlobalKeys = {
    epost_service_key: ctx?.contract?.issuer === 'epost' ? ctx.serviceKey : undefined,
    goodsflow_api_key: ctx?.contract?.issuer === 'goodsflow' ? ctx.serviceKey : undefined,
  };
  const issuer = ctx && mode !== 'off' ? selectFn(mode, ctx.contract.issuer, keys) : null;

  if (!issuer || !ctx || mode === 'off') {
    return { status: 200, body: { state: 'UNKNOWN', code: 'PARCEL_PROVIDER_OFF' } };
  }

  let lookupRes: any;
  try {
    const vendorOrderNo = issueData.vendor_order_no;
    lookupRes = await issuer.lookup(vendorOrderNo, ctx);
  } catch {
    lookupRes = { ok: 'unknown', code: 'LOOKUP_FAILED' };
  }

  const createdAtMs = typeof issueData.created_at === 'number'
    ? issueData.created_at
    : Number(issueData.created_at || 0);

  if (lookupRes.ok === true) {
    const fin = await finalizeBox(db, actor, {
      cc, issueId, result: lookupRes, nowMs, from: ['UNKNOWN'], transitionActor: 'RESOLVE',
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

  const isFinalityPassed = nowMs - createdAtMs >= (issuer.finalityMinutes || 120) * 60000;
  if ((lookupRes.code === 'NOT_FOUND' || lookupRes.code === 'CANCELED') && isFinalityPassed) {
    const fin = await finalizeBox(db, actor, {
      cc, issueId,
      result: { ok: false, retryable: false, code: 'NOT_FOUND_FINAL', message: '업체에 발행 기록 없음' },
      nowMs, from: ['UNKNOWN'], transitionActor: 'RESOLVE',
      failedExtra: { was_unknown: true, relookup_at: nowMs + 3600000 },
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

  let manualReq = Boolean(issueData.manual_required);
  await db.runTransaction(async (tx: any) => {
    const issueRef = db.collection('Companies').doc(cc).collection('WaybillIssues').doc(issueId);
    const snap = await tx.get(issueRef);
    if (!snap.exists) return;
    const cur = snap.data();
    if (cur.state !== 'UNKNOWN') return;

    const prevAttempts = typeof cur.attempts === 'number' ? cur.attempts : 0;
    const nextAttempts = prevAttempts + 1;
    const is20 = nextAttempts >= 20;
    const alreadyManual = cur.manual_required === true;

    const updates: Record<string, any> = {
      attempts: nextAttempts,
      last_lookup_at: nowMs,
    };
    if (is20 && !alreadyManual) {
      updates.manual_required = true;
      updates.manual_required_at = nowMs;
      manualReq = true;
    } else {
      manualReq = alreadyManual;
    }
    tx.set(issueRef, updates, { merge: true });
  });

  return { status: 200, body: { state: 'UNKNOWN', manual_required: manualReq } };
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

  if (['ISSUED', 'FAILED', 'CANCELED', 'ORPHAN', 'ORPHAN_ACKED', 'CANCEL_PENDING'].includes(issue.state)) {
    return {
      status: 200,
      body: {
        state: issue.state,
        ...(issue.tracking_number ? { tracking_number: issue.tracking_number } : {}),
        ...(issue.error_code ? { code: issue.error_code } : {}),
      },
    };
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

    await finalizeBox(db, actor, {
      cc, issueId, result: { ok: 'unknown', code: 'CALL_INTERRUPTED', message: '호출 중단' }, nowMs,
    });
    const refreshedSnap = await issueRef.get();
    const refreshed = refreshedSnap.exists ? refreshedSnap.data() : { ...issue, state: 'UNKNOWN' };
    return handleUnknown(db, actor, cc, issueId, refreshed, nowMs, deps);
  }

  if (issue.state === 'UNKNOWN') {
    return handleUnknown(db, actor, cc, issueId, issue, nowMs, deps);
  }

  return { status: 200, body: { state: issue.state } };
}
