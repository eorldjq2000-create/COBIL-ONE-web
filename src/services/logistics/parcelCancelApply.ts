import { prepareDeleteWaybill } from '@/lib/logistics/waybill/waybillWrite';
import { readRefundState, writeRefundUsage } from '@/services/usage/meteredUsage';
import { writeUsageExtras } from '@/services/usage/usageMonthly';
import { usageMonthId } from '@/lib/usage/usageFeatures';
import { planTransition, type IssueState, type TransitionActor } from './parcelIssueTransitions';
import { readIdemSync, writeIdemSync } from './parcelIssueIdemSync';
import { readParcelIdemLog } from '@/lib/logistics/parcelIdempotencyLog';

export interface CancelApplyActor {
  uid: string;
  company_code: string;
  [key: string]: unknown;
}

export interface ApplyCancelOutcomeParams {
  cc: string;
  issueId: string;
  outcome: 'CANCELED' | 'ALIVE' | 'REJECTED';
  rejectCode?: string;
  nowMs: number;
  transitionActor: TransitionActor;
}

export interface ApplyCancelOutcomeResult {
  state: IssueState;
  status?: number;
  code?: string;
  reason_code?: string;
  rejectCode?: string;
  tracking_number?: string;
  transitioned: boolean;
}

export async function applyCancelOutcome(
  db: any,
  actor: CancelApplyActor,
  params: ApplyCancelOutcomeParams
): Promise<ApplyCancelOutcomeResult> {
  const { cc, issueId, outcome, rejectCode, nowMs, transitionActor } = params;

  return db.runTransaction(async (tx: any) => {
    const issueRef = db.collection('Companies').doc(cc).collection('WaybillIssues').doc(issueId);
    const issueSnap = await tx.get(issueRef);
    if (!issueSnap.exists) {
      throw Object.assign(new Error('발행 건을 찾을 수 없습니다.'), { status: 404, code: 'ISSUE_NOT_FOUND' });
    }
    const issue = issueSnap.data();

    const isCancelPending = issue.state === 'CANCEL_PENDING';
    const isOrphanCronCancel = issue.state === 'ORPHAN' && transitionActor === 'CRON' && outcome === 'CANCELED';
    if (!isCancelPending && !isOrphanCronCancel) {
      if (issue.cancel_op_key) {
        const cancelLog = await readParcelIdemLog(tx, db, cc, 'parcel_cancel', issue.cancel_op_key);
        if (cancelLog?.ref && cancelLog.existing?.state === 'PENDING') {
          tx.set(cancelLog.ref, { state: 'DONE', response: { state: issue.state }, updated_at: nowMs }, { merge: true });
        }
      }
      return {
        state: issue.state as IssueState,
        tracking_number: issue.tracking_number,
        rejectCode: issue.cancel_rejected_code,
        reason_code: issue.cancel_rejected_code,
        transitioned: false,
      };
    }

    const shipRef = db.collection('Companies').doc(cc).collection('Shipments').doc(issue.shipment_id);
    const contractRef = db.collection('Companies').doc(cc).collection('CarrierContracts').doc(issue.carrier_code);

    const reads: Promise<any>[] = [
      tx.get(shipRef),
      tx.get(contractRef),
      readIdemSync(tx, db, cc, issue, issueId),
    ];
    if (issue.cancel_op_key) reads.push(readParcelIdemLog(tx, db, cc, 'parcel_cancel', issue.cancel_op_key));
    if (outcome === 'CANCELED') reads.push(readRefundState(tx, db, { cc, feature: 'waybill_issue', unitKey: issueId }));

    const results = await Promise.all(reads);
    const [shipSnap, contractSnap, idemSync] = [results[0], results[1], results[2]];
    let idx = 3;
    const cancelIdem = issue.cancel_op_key ? results[idx++] : null;
    const refundState = outcome === 'CANCELED' ? results[idx++] : null;

    const shipData = shipSnap.exists ? shipSnap.data() : {};
    const contractDoc = contractSnap.exists ? contractSnap.data() : {};

    const targetState: IssueState = outcome === 'CANCELED' ? 'CANCELED' : 'ISSUED';
    const trans = planTransition({
      from: issue.state as IssueState,
      to: targetState,
      counterValues: { in_flight: contractDoc.in_flight || 0, parcel_issue_pending: shipData.parcel_issue_pending || 0 },
      ctx: { actor: transitionActor },
    });
    if (!trans.ok) throw Object.assign(new Error(trans.code), { status: 409, code: trans.code });

    tx.set(contractRef, { in_flight: trans.next.in_flight }, { merge: true });

    if (outcome === 'CANCELED') {
      let nextWaybills = shipData.waybills || [];
      const shipUpdate: Record<string, any> = {};

      if (issue.tracking_number) {
        const hasWaybill = Array.isArray(shipData.waybills) &&
          shipData.waybills.some((wb: any) => wb?.tracking_number === issue.tracking_number);
        if (issue.state !== 'ORPHAN' || hasWaybill) {
          try {
            const prep = prepareDeleteWaybill(shipData, issue.tracking_number, actor.uid, new Date(nowMs));
            Object.assign(shipUpdate, prep.updateData);
            nextWaybills = prep.nextWaybills;
          } catch (err: any) {
            if (err?.code !== 'NOT_FOUND') throw err;
          }
        }
      }
      shipUpdate.parcel_issue_pending = trans.next.parcel_issue_pending;
      tx.set(shipRef, shipUpdate, { merge: true });
      tx.set(issueRef, { state: 'CANCELED', canceled_at: nowMs }, { merge: true });

      const isCharged = Boolean((issue.charged_coins && issue.charged_coins > 0) || issue.coin_ledger_id);
      if (isCharged) {
        const refRes = refundState
          ? writeRefundUsage(tx, db, refundState, { uid: actor.uid, description: '택배 송장 취소 환불' })
          : { refunded: false, coins: 0 };
        if (!refRes.refunded && (!refundState || !refundState.alreadyRefunded)) {
          throw Object.assign(new Error('REFUND_INVARIANT_BROKEN'), { status: 500, code: 'REFUND_INVARIANT_BROKEN' });
        }
      }

      writeUsageExtras(tx, db, { cc, feature: 'waybill_issue', month: issue.usage_month || usageMonthId(new Date(nowMs)) }, { succeeded: -1 });
      writeIdemSync(tx, idemSync, { issueId, state: 'CANCELED', waybills: nextWaybills, nowMs });

      if (cancelIdem?.ref) {
        tx.set(cancelIdem.ref, { state: 'DONE', response: { state: 'CANCELED' }, updated_at: nowMs }, { merge: true });
      }
      return { state: 'CANCELED', transitioned: true };
    }

    tx.set(shipRef, { parcel_issue_pending: trans.next.parcel_issue_pending }, { merge: true });
    let reasonCode: string | undefined;
    const issueUpdates: Record<string, any> = { state: 'ISSUED' };
    if (outcome === 'REJECTED') {
      reasonCode = rejectCode && /^[A-Z0-9_]{1,40}$/.test(rejectCode) ? rejectCode : 'VENDOR_REJECTED';
      issueUpdates.cancel_rejected_code = reasonCode;
      issueUpdates.cancel_rejected_at = nowMs;
    }
    tx.set(issueRef, issueUpdates, { merge: true });
    writeIdemSync(tx, idemSync, { issueId, state: 'ISSUED', tracking_number: issue.tracking_number, waybills: shipData.waybills || [], nowMs });

    if (cancelIdem?.ref) {
      const resp = outcome === 'REJECTED'
        ? { status: 409, code: 'CANCEL_REJECTED', reason_code: reasonCode }
        : { state: 'ISSUED' };
      tx.set(cancelIdem.ref, { state: 'DONE', response: resp, updated_at: nowMs }, { merge: true });
    }

    if (outcome === 'REJECTED') {
      return { state: 'ISSUED', status: 409, code: 'CANCEL_REJECTED', rejectCode: reasonCode, reason_code: reasonCode, tracking_number: issue.tracking_number, transitioned: true };
    }
    return { state: 'ISSUED', tracking_number: issue.tracking_number, transitioned: true };
  });
}
