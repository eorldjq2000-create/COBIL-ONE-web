import { finalizeBox, type FinalizeBoxActor } from './parcelIssueFinalize';
import { buildProviderContext } from '@/lib/logistics/issue/providerContext.server';
import { selectIssuer, type GlobalKeys } from '@/lib/logistics/issue/issuer';
import type { IssueState } from './parcelIssueTransitions';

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

export async function handleUnknown(
  db: any,
  actor: FinalizeBoxActor,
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
        ...(fin.manual_required !== undefined ? { manual_required: fin.manual_required } : {}),
        ...(fin.error_code ? { code: fin.error_code } : {}),
      },
    };
  }

  const isFinalityPassed = nowMs - createdAtMs >= issuer.finalityMinutes * 60000;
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

  const casResult = await db.runTransaction(async (tx: any) => {
    const issueRef = db.collection('Companies').doc(cc).collection('WaybillIssues').doc(issueId);
    const snap = await tx.get(issueRef);
    if (!snap.exists) return { state: 'UNKNOWN' as IssueState };
    const cur = snap.data();
    if (cur.state !== 'UNKNOWN') {
      return {
        state: cur.state as IssueState,
        tracking_number: cur.tracking_number,
        code: cur.error_code,
        manual_required: cur.manual_required,
      };
    }

    const prevAttempts = typeof cur.attempts === 'number' ? cur.attempts : 0;
    const nextAttempts = prevAttempts + 1;
    const is20 = nextAttempts >= 20;
    const alreadyManual = cur.manual_required === true;

    const updates: Record<string, any> = {
      attempts: nextAttempts,
      last_lookup_at: nowMs,
    };
    let manualReq = alreadyManual;
    if (is20 && !alreadyManual) {
      updates.manual_required = true;
      updates.manual_required_at = nowMs;
      manualReq = true;
    }
    tx.set(issueRef, updates, { merge: true });
    return {
      state: 'UNKNOWN' as IssueState,
      manual_required: manualReq,
    };
  });

  return {
    status: 200,
    body: {
      state: casResult.state,
      ...(casResult.tracking_number ? { tracking_number: casResult.tracking_number } : {}),
      ...(casResult.code ? { code: casResult.code } : {}),
      ...(casResult.manual_required !== undefined ? { manual_required: casResult.manual_required } : {}),
    },
  };
}
