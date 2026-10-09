import { normalizeTrackingNo } from '@/lib/logistics/waybill/waybill';
import { prepareAttachWaybill, ALLOWED_WAYBILL_STATUSES } from '@/lib/logistics/waybill/waybillWrite';
import { getShipmentStatus } from '@/lib/logistics/shipmentStatus';
import { nextTrackingAt } from '@/lib/logistics/waybill/trackingSchedule';
import { readParcelIdemLog } from '@/lib/logistics/parcelIdempotencyLog';
import { readRefundState, writeRefundUsage } from '@/services/usage/meteredUsage';
import { writeUsageExtras } from '@/services/usage/usageMonthly';
import { usageMonthId } from '@/lib/usage/usageFeatures';
import { planTransition, type IssueState } from './parcelIssueTransitions';
import type { IssueResult } from '@/lib/logistics/issue/classifyHttp';

const FIXED_ERROR_MSGS: Record<string, string> = {
  INVALID_INPUT: '입력값이 올바르지 않습니다.', RECIPIENT_INVALID: '수취인 정보가 올바르지 않습니다.',
  VENDOR_REJECTED: '업체에서 발행을 거부했습니다.', PROVIDER_OFF: '공급자 연동이 꺼져 있습니다.',
  BUDGET: '요청 시간 예산이 초과되었습니다.', RATE_LIMITED: '발행 한도를 초과했습니다.',
  INSUFFICIENT_COINS: '코인이 부족합니다.', VENDOR_ERROR: '업체 오류가 발생했습니다.',
};

export interface FinalizeBoxActor { uid: string; company_code: string; [key: string]: unknown; }
export interface FinalizeBoxOptions { cc: string; issueId: string; result: IssueResult; nowMs: number; preCall?: boolean; }

export async function finalizeBox(
  db: any,
  actor: FinalizeBoxActor,
  options: FinalizeBoxOptions
): Promise<{ issue_id: string; state: IssueState; tracking_number?: string; error_code?: string }> {
  const { cc, issueId, result, nowMs } = options;

  return db.runTransaction(async (tx: any) => {
    // 1. Reads
    const issueRef = db.collection('Companies').doc(cc).collection('WaybillIssues').doc(issueId);
    const issueSnap = await tx.get(issueRef);
    if (!issueSnap.exists) throw Object.assign(new Error('발행 건을 찾을 수 없습니다.'), { status: 404, code: 'ISSUE_NOT_FOUND' });
    const issueData = issueSnap.data();
    if (issueData.state !== 'PENDING') {
      return { issue_id: issueId, state: issueData.state, tracking_number: issueData.tracking_number, error_code: issueData.error_code };
    }

    let effResult = result;
    if (options.preCall && issueData.call_started_at) {
      effResult = { ok: 'unknown', code: 'CALL_INTERRUPTED', message: '호출이 중단되었습니다.' };
    }

    const shipRef = db.collection('Companies').doc(cc).collection('Shipments').doc(issueData.shipment_id);
    const contractRef = db.collection('Companies').doc(cc).collection('CarrierContracts').doc(issueData.carrier_code);
    const [shipSnap, contractSnap, idemLog] = await Promise.all([
      tx.get(shipRef),
      tx.get(contractRef),
      readParcelIdemLog(tx, db, cc, 'parcel_issue', issueData.op_key),
    ]);
    const shipData = shipSnap.exists ? shipSnap.data() : {};
    const contractDoc = contractSnap.exists ? contractSnap.data() : {};

    const siblingIds: string[] = idemLog.existing?.issue_ids || [];
    const otherSnaps = await Promise.all(
      siblingIds.filter((id: string) => id !== issueId).map((id: string) => tx.get(db.collection('Companies').doc(cc).collection('WaybillIssues').doc(id)))
    );

    let dupSnap: any = null, ledgerSnap: any = null, refundState: any = null;
    const normTracking = effResult.ok === true ? normalizeTrackingNo(effResult.trackingNumber) : null;

    if (effResult.ok === true && normTracking) {
      dupSnap = await tx.get(db.collection('Companies').doc(cc).collection('Shipments').where('tracking_numbers', 'array-contains', normTracking));
      if (issueData.coin_ledger_id) {
        ledgerSnap = await tx.get(db.collection('Companies').doc(cc).collection('CoinTransactions').doc(issueData.coin_ledger_id));
      }
    } else if (effResult.ok === false) {
      refundState = await readRefundState(tx, db, { cc, feature: 'waybill_issue', unitKey: issueId });
    }

    // 2. State & Attach Determination
    let targetState: IssueState = 'UNKNOWN', errorCode: string | undefined, errorMessage: string | undefined;
    let shipmentUpdate: Record<string, any> | null = null, nextWaybills: any[] | null = null;

    if (effResult.ok === true) {
      const shipStatus = getShipmentStatus(shipData);
      if (!normTracking) {
        targetState = 'UNKNOWN'; errorCode = 'VENDOR_NUMBER_INVALID';
      } else if (dupSnap?.docs?.some((d: any) => d.id !== issueData.shipment_id)) {
        targetState = 'UNKNOWN'; errorCode = 'DUPLICATE_TRACKING';
      } else if (['CANCELED', 'DELIVERED'].includes(shipStatus) || !ALLOWED_WAYBILL_STATUSES.includes(shipStatus as any)) {
        targetState = 'ORPHAN';
      } else if (issueData.coin_ledger_id && ledgerSnap?.data()?.status !== 'PROCESSING') {
        targetState = 'UNKNOWN'; errorCode = 'LEDGER_STATE_MISMATCH';
      } else {
        try {
          const prep = prepareAttachWaybill(
            shipData,
            { carrier_code: issueData.carrier_code, tracking_number: normTracking, boxes: 1,
              issued_via: issueData.issuer, issue_id: issueId, issue_ref: effResult.issueRef ?? null, issue_env: issueData.issue_env },
            actor.uid, new Date(nowMs)
          );
          if (prep.idempotent) {
            const match = (shipData.waybills || []).find((w: any) => (normalizeTrackingNo(w.tracking_number) ?? w.tracking_number?.toUpperCase()) === normTracking);
            if (match?.issue_id === issueId) {
              targetState = 'ISSUED'; nextWaybills = shipData.waybills || [];
            } else {
              targetState = 'UNKNOWN'; errorCode = 'DUPLICATE_TRACKING_IN_SHIPMENT';
            }
          } else {
            targetState = 'ISSUED'; shipmentUpdate = prep.updateData; nextWaybills = prep.nextWaybills;
          }
        } catch (err: any) {
          if (err.code === 'MAX_WAYBILLS_EXCEEDED') { targetState = 'ORPHAN'; }
          else { targetState = 'UNKNOWN'; errorCode = err.code || 'ATTACH_FAILED'; }
        }
      }
    } else if (effResult.ok === false) {
      targetState = 'FAILED';
      const rawCode = effResult.code || 'VENDOR_ERROR';
      errorCode = /^[A-Z0-9_]{1,40}$/.test(rawCode) ? rawCode : 'VENDOR_REJECTED';
      errorMessage = FIXED_ERROR_MSGS[errorCode] || '업체에서 발행을 거부했습니다.';
    } else {
      targetState = 'UNKNOWN';
      const rawCode = effResult.code || 'CALL_TIMEOUT';
      errorCode = /^[A-Z0-9_]{1,40}$/.test(rawCode) ? rawCode : 'CALL_TIMEOUT';
    }

    // 3. Counter transitions
    const trans = planTransition({
      from: 'PENDING', to: targetState,
      counterValues: { in_flight: contractDoc.in_flight || 0, parcel_issue_pending: shipData.parcel_issue_pending || 0 },
      ctx: { actor: 'FINALIZE' },
    });
    if (!trans.ok) throw Object.assign(new Error(trans.code), { status: 409, code: trans.code });

    // 4. Writes
    tx.set(contractRef, { in_flight: trans.next.in_flight }, { merge: true });

    if (targetState === 'ISSUED') {
      if (shipmentUpdate) {
        shipmentUpdate.parcel_issue_pending = trans.next.parcel_issue_pending;
        shipmentUpdate.delivery_method = 'PARCEL';
        shipmentUpdate.tracking_next_at = nextTrackingAt({ nowMs });
        tx.set(shipRef, shipmentUpdate, { merge: true });
      } else {
        tx.set(shipRef, { parcel_issue_pending: trans.next.parcel_issue_pending }, { merge: true });
      }
      const issueRefVal = effResult.ok === true ? effResult.issueRef || null : null;
      tx.set(issueRef, { state: 'ISSUED', tracking_number: normTracking, issue_ref: issueRefVal, finalized_at: nowMs }, { merge: true });
      if (issueData.coin_ledger_id) {
        tx.update(db.collection('Companies').doc(cc).collection('CoinTransactions').doc(issueData.coin_ledger_id), { status: 'COMPLETED' });
      }
      writeUsageExtras(tx, db, { cc, feature: 'waybill_issue', month: issueData.usage_month || usageMonthId(new Date(nowMs)) }, { succeeded: 1 });
      if (shipData.client_id) {
        tx.set(db.collection('Companies').doc(cc).collection('ClientDeliveryAddresses').doc(shipData.client_id), {
          receiver_name: issueData.recipient.name, phone: issueData.recipient.phone, zip_code: issueData.recipient.zip,
          address: issueData.recipient.address, address_detail: issueData.recipient.address_detail || '',
        }, { merge: true });
      }
    } else {
      tx.set(shipRef, { parcel_issue_pending: trans.next.parcel_issue_pending }, { merge: true });
      if (targetState === 'FAILED') {
        const isCharged = (issueData.charged_coins && issueData.charged_coins > 0) || issueData.coin_ledger_id;
        if (isCharged && refundState) {
          const refRes = writeRefundUsage(tx, db, refundState, { uid: actor.uid, description: '택배 송장 발행 실패 환불' });
          if (!refRes.refunded) throw new Error('REFUND_INVARIANT_BROKEN');
        }
        writeUsageExtras(tx, db, { cc, feature: 'waybill_issue', month: issueData.usage_month || usageMonthId(new Date(nowMs)) }, { failed: 1 });
        tx.set(issueRef, { state: 'FAILED', error_code: errorCode, error_message: errorMessage, finalized_at: nowMs }, { merge: true });
      } else if (targetState === 'ORPHAN') {
        tx.set(issueRef, { state: 'ORPHAN', tracking_number: normTracking || null, finalized_at: nowMs }, { merge: true });
      } else {
        tx.set(issueRef, { state: 'UNKNOWN', error_code: errorCode, finalized_at: nowMs }, { merge: true });
      }
    }

    // 5. Idempotency Log update
    const allDone = otherSnaps.every((s: any) => s.exists && s.data().state !== 'PENDING');
    const results = siblingIds.map((id: string) => {
      const isCur = id === issueId;
      const s = isCur ? null : otherSnaps.find((x: any) => x.id === id);
      const d = isCur ? {} : (s?.exists ? s.data() : {});
      const st = isCur ? targetState : (d.state || 'PENDING');
      const trk = isCur ? (targetState === 'ISSUED' ? normTracking : undefined) : d.tracking_number;
      const ec = isCur ? errorCode : d.error_code;
      return { issue_id: id, state: st, ...(trk ? { tracking_number: trk } : {}), ...(ec ? { error_code: ec } : {}) };
    });

    if (idemLog.ref) {
      tx.set(idemLog.ref, {
        state: allDone ? 'DONE' : 'PARTIAL',
        response: { results, shipment: { waybills: nextWaybills || shipData.waybills || [] } },
        updated_at: nowMs,
      }, { merge: true });
    }

    return {
      issue_id: issueId, state: targetState,
      ...(targetState === 'ISSUED' && normTracking ? { tracking_number: normTracking } : {}),
      ...(errorCode ? { error_code: errorCode } : {}),
    };
  });
}
