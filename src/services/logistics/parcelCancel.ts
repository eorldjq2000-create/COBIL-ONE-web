import { createHash } from 'crypto';
import { parseIdempotencyKey, opKey } from '@/lib/logistics/idempotencyKey';
import { canIssueParcel } from '@/lib/logistics/parcel/canIssueParcel';
import { validateOrderBranchPermission } from '@/lib/logistics/executeShipment.parts';
import { getShipmentStatus } from '@/lib/logistics/shipmentStatus';
import { buildProviderContext } from '@/lib/logistics/issue/providerContext.server';
import { selectIssuer, type GlobalKeys } from '@/lib/logistics/issue/issuer';
import { readParcelIdemLog, judgeParcelIdemLog, buildParcelIdemLog } from '@/lib/logistics/parcelIdempotencyLog';
import { readIdemSync, writeIdemSync } from './parcelIssueIdemSync';
import { planTransition } from './parcelIssueTransitions';
import { applyCancelOutcome } from './parcelCancelApply';

export interface CancelIssueActor {
  uid: string;
  company_code: string;
  userData: { role?: string; branch?: string; rank?: string; [key: string]: unknown };
  [key: string]: unknown;
}

export interface CancelIssueTarget {
  cc: string;
  issueId: string;
  idemHeader: unknown;
  nowMs: number;
}

export interface CancelIssueDeps {
  selectIssuerFn?: typeof selectIssuer;
  env?: any;
  [key: string]: unknown;
}

export interface CancelIssueResult {
  status: number;
  body: any;
}

export async function cancelIssue(
  db: any,
  actor: CancelIssueActor,
  target: CancelIssueTarget,
  deps?: CancelIssueDeps
): Promise<CancelIssueResult> {
  const { cc, issueId, idemHeader, nowMs } = target;

  const parsedKey = parseIdempotencyKey(idemHeader);
  if (!parsedKey.ok) throw Object.assign(new Error('유효하지 않은 Idempotency-Key입니다.'), { status: 400, code: 'INVALID_IDEMPOTENCY_KEY' });
  const key = parsedKey.key;

  const allowed = await canIssueParcel(actor, db);
  if (!allowed) throw Object.assign(new Error('택배 송장 취소 권한이 없습니다.'), { status: 403, code: 'PARCEL_FORBIDDEN' });

  const opK = opKey(cc, 'parcel_cancel', key);
  const requestHash = createHash('sha256').update(issueId).digest('hex');

  const tx1Res = await db.runTransaction(async (tx: any) => {
    const cancelLog = await readParcelIdemLog(tx, db, cc, 'parcel_cancel', opK);
    const issueRef = db.collection('Companies').doc(cc).collection('WaybillIssues').doc(issueId);
    const issueSnap = await tx.get(issueRef);

    let shipData: any = {}, contractDoc: any = {}, shipRef: any = null, contractRef: any = null, idemSync: any = null;
    if (issueSnap.exists) {
      const issueData = issueSnap.data();
      shipRef = db.collection('Companies').doc(cc).collection('Shipments').doc(issueData.shipment_id);
      contractRef = db.collection('Companies').doc(cc).collection('CarrierContracts').doc(issueData.carrier_code);
      const [shipSnap, contractSnap, sync] = await Promise.all([
        tx.get(shipRef), tx.get(contractRef), readIdemSync(tx, db, cc, issueData, issueId),
      ]);
      shipData = shipSnap.exists ? shipSnap.data() : {};
      contractDoc = contractSnap.exists ? contractSnap.data() : {};
      idemSync = sync;
    }

    const judge = judgeParcelIdemLog(cancelLog.existing, { operation: 'parcel_cancel', requestHash });
    if (!judge.ok) throw Object.assign(new Error(judge.code), { status: 409, code: judge.code });

    if (judge.action === 'REPLAY') {
      if (cancelLog.existing?.state === 'DONE') {
        const resp = judge.response as any;
        if (resp && typeof resp === 'object' && resp.status === 409) {
          return { early: true, status: 409, body: { error: '업체에서 취소를 거부했습니다.', code: resp.code || 'CANCEL_REJECTED', ...(resp.reason_code ? { reason_code: resp.reason_code } : {}) } };
        }
        return { early: true, status: 200, body: judge.response };
      }
      return { early: true, status: 202, body: { state: 'CANCEL_PENDING' } };
    }

    if (!issueSnap.exists) throw Object.assign(new Error('발행 건을 찾을 수 없습니다.'), { status: 404, code: 'ISSUE_NOT_FOUND' });
    const issueData = issueSnap.data();
    if (issueData.state === 'CANCELED') return { early: true, status: 200, body: { state: 'CANCELED' } };
    if (issueData.state !== 'ISSUED') throw Object.assign(new Error(`현재 상태(${issueData.state})에서는 취소할 수 없습니다.`), { status: 409, code: 'INVALID_STATUS', state: issueData.state });

    const shipStatus = getShipmentStatus(shipData);
    if (shipStatus === 'DELIVERED' || shipStatus === 'CANCELED') throw Object.assign(new Error(`출하 상태(${shipStatus})에서는 취소할 수 없습니다.`), { status: 409, code: 'INVALID_STATUS' });

    validateOrderBranchPermission(shipData, actor.userData?.branch || '', actor.userData?.role || '', actor.userData?.rank || '사원');

    const trans = planTransition({
      from: 'ISSUED', to: 'CANCEL_PENDING',
      counterValues: { in_flight: contractDoc.in_flight || 0, parcel_issue_pending: shipData.parcel_issue_pending || 0 },
      ctx: { actor: 'CANCEL' },
    });
    if (!trans.ok) throw Object.assign(new Error(trans.code), { status: 409, code: trans.code });

    tx.set(contractRef, { in_flight: trans.next.in_flight }, { merge: true });
    tx.set(shipRef, { parcel_issue_pending: trans.next.parcel_issue_pending }, { merge: true });
    tx.set(issueRef, { state: 'CANCEL_PENDING', cancel_requested_at: nowMs, cancel_op_key: opK, cancel_by: actor.uid }, { merge: true });

    const newCancelLog = buildParcelIdemLog({
      operation: 'parcel_cancel', state: 'PENDING', issueIds: [issueId], requestHash, response: { state: 'CANCEL_PENDING' }, nowMs,
    });
    tx.set(cancelLog.ref, newCancelLog);
    writeIdemSync(tx, idemSync, { issueId, state: 'CANCEL_PENDING', tracking_number: issueData.tracking_number, waybills: shipData.waybills || [], nowMs });

    return { early: false, issue: issueData, contract: contractDoc };
  });

  if (tx1Res.early) return { status: tx1Res.status, body: tx1Res.body };

  const { issue, contract } = tx1Res;
  const { mode, ctx } = await buildProviderContext(db, cc, contract, { env: deps?.env, nowMs });
  const selectFn = deps?.selectIssuerFn ?? selectIssuer;
  const keys: GlobalKeys = {
    epost_service_key: ctx?.contract?.issuer === 'epost' ? ctx.serviceKey : undefined,
    goodsflow_api_key: ctx?.contract?.issuer === 'goodsflow' ? ctx.serviceKey : undefined,
  };
  const issuer = ctx && mode !== 'off' ? selectFn(mode, ctx.contract.issuer, keys) : null;

  let cancelRes: any = { ok: 'unknown' };
  if (issuer && ctx && mode !== 'off' && issue.issue_ref) {
    try {
      const rawRes = await issuer.cancel(issue.issue_ref, ctx, nowMs);
      if (rawRes && typeof rawRes === 'object' && (rawRes.ok === true || rawRes.ok === false)) {
        cancelRes = rawRes;
      } else {
        cancelRes = { ok: 'unknown' };
      }
    } catch {
      cancelRes = { ok: 'unknown' };
    }
  }

  if (cancelRes.ok === true) {
    const outcome = await applyCancelOutcome(db, actor, { cc, issueId, outcome: 'CANCELED', nowMs, transitionActor: 'CANCEL' });
    return { status: 200, body: { state: outcome.state } };
  }

  if (cancelRes.ok === false && cancelRes.code !== 'NOT_FOUND') {
    const outcome = await applyCancelOutcome(db, actor, { cc, issueId, outcome: 'REJECTED', rejectCode: cancelRes.code, nowMs, transitionActor: 'CANCEL' });
    if (outcome.state === 'ISSUED' && outcome.transitioned) {
      return {
        status: 409,
        body: { error: '업체에서 취소를 거부했습니다.', code: 'CANCEL_REJECTED', reason_code: outcome.rejectCode || outcome.reason_code || 'VENDOR_REJECTED' },
      };
    }
    return { status: 200, body: { state: outcome.state } };
  }

  return { status: 202, body: { state: 'CANCEL_PENDING' } };
}
