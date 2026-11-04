import crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { AdminSession, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { getPaymentInfoV2, cancelPaymentV2 } from '@/lib/portone';
import { computeSubscriptionRefundUpdates } from './subscriptionRefundPlan';
import { SubscriptionRefundRequestItem, isEffectiveCanc } from './subscriptionRefundTypes';

export async function approveSubscriptionRefund(
  adminSession: AdminSession | { email: string; uid: string },
  requestId: string
) {
  const requestRef = adminDb.collection('SubscriptionRefundRequests').doc(requestId);
  const attemptId = crypto.randomUUID();
  let reqData: SubscriptionRefundRequestItem | null = null;
  let isAlreadyCompleted = false;

  try {
    await adminDb.runTransaction(async (t) => {
      const curSnap = await t.get(requestRef);
      if (!curSnap.exists) throw new Error('NOT_FOUND: Refund request not found.');
      const d = curSnap.data() as SubscriptionRefundRequestItem;
      if (d.status === 'COMPLETED') {
        isAlreadyCompleted = true;
        reqData = d;
        return;
      }
      if (d.status !== 'REQUESTED' && d.status !== 'PG_REQUESTED') {
        throw new Error(`REFUND_STATE_CHANGED: Request status is ${d.status}`);
      }
      t.update(requestRef, {
        status: 'PG_REQUESTED',
        pg_attempt_id: attemptId,
        pg_attempt_at: FieldValue.serverTimestamp(),
        processed_by: adminSession.email || adminSession.uid,
        processed_at: FieldValue.serverTimestamp(),
      });
      reqData = { ...d, status: 'PG_REQUESTED', pg_attempt_id: attemptId };
    });
  } catch (err: any) {
    if (err.message?.startsWith('NOT_FOUND:')) return { success: false, error: err.message, status: 404 };
    if (err.message?.includes('REFUND_STATE_CHANGED')) return { success: false, error: err.message, status: 409 };
    return { success: false, error: 'Internal server error', status: 500 };
  }

  if (isAlreadyCompleted) return { success: true, message: 'Already processed', alreadyProcessed: true, requestId, status: 200 };
  if (!reqData) return { success: false, error: 'NOT_FOUND: Refund request not found.', status: 404 };
  const activeReqData = reqData as SubscriptionRefundRequestItem;

  const paymentId = activeReqData.payment_id;
  const isCreditOnly = activeReqData.amount === 0 && (activeReqData.credits_applied || 0) > 0;

  let pgCancellationId: string | null = null;
  let pgCancelledAt: string | null = null;

  if (!isCreditOnly) {
    let paymentInfo: any;
    try {
      paymentInfo = await getPaymentInfoV2(paymentId);
    } catch (err: any) {
      return { success: false, error: `PAYMENT_INFO_FAILED: ${err.message || 'Payment lookup failed'}`, status: 502 };
    }

    const existingCanc = Array.isArray(paymentInfo?.cancellations)
      ? paymentInfo.cancellations.find((c: any) => isEffectiveCanc(c, requestId))
      : null;
    pgCancellationId = existingCanc?.id || null;
    pgCancelledAt = existingCanc?.cancelledAt || null;

    if (!existingCanc) {
      const total = typeof paymentInfo?.amount?.total === 'number' ? paymentInfo.amount.total : 0;
      const cancelled = typeof paymentInfo?.amount?.cancelled === 'number' ? paymentInfo.amount.cancelled : 0;
      const cancellableAmount = paymentInfo?.cancellableAmount ?? paymentInfo?.amount?.cancellable ?? (total - cancelled);
      if (cancellableAmount < activeReqData.amount) {
        return { success: false, error: 'CANCELLABLE_MISMATCH: Cancellable amount is less than requested amount', status: 502 };
      }
      try {
        const cancelRes = await cancelPaymentV2(paymentId, `SUB_REFUND:${requestId}`, {
          amount: activeReqData.amount,
          currentCancellableAmount: cancellableAmount,
        });
        pgCancellationId = cancelRes?.cancellation?.id || cancelRes?.id || 'pg_canc_done';
        pgCancelledAt = cancelRes?.cancellation?.cancelledAt || new Date().toISOString();
      } catch (err: any) {
        return { success: false, error: `PAYMENT_CANCEL_FAILED: ${err.message || 'PG cancel call failed'}`, status: 502 };
      }
    }
  }

  const companyRef = adminDb.collection('Companies').doc(activeReqData.company_code);
  const paymentRef = adminDb.collection('payments').doc(paymentId);
  const pendingPaymentRef = adminDb.collection('PendingPayments').doc(paymentId);

  try {
    await adminDb.runTransaction(async (t) => {
      const [rSnap, cSnap, pSnap, ppSnap] = await Promise.all([
        t.get(requestRef),
        t.get(companyRef),
        t.get(paymentRef),
        t.get(pendingPaymentRef),
      ]);
      if (!rSnap.exists || !cSnap.exists) throw new Error('NOT_FOUND: Record missing');

      const paymentData = pSnap.exists
        ? pSnap.data()
        : { charge_kind: activeReqData.charge_kind, credits_applied: activeReqData.credits_applied };

      const rData = rSnap.data() as SubscriptionRefundRequestItem;
      const isValid = rData.status === 'PG_REQUESTED' && rData.pg_attempt_id === attemptId;
      if (!isValid) {
        throw new Error(`SUB_REFUND_STATE_MISMATCH: req_status=${rData.status}, req_attempt=${rData.pg_attempt_id}, expected_attempt=${attemptId}`);
      }

      const cData = cSnap.data() || {};
      const uSnap = cData.master_uid ? await t.get(adminDb.collection('Users').doc(cData.master_uid)) : null;
      const uData = uSnap?.exists ? uSnap.data() : {};

      const { companyUpdates, userUpdates } = computeSubscriptionRefundUpdates({
        companyData: cData,
        userData: uData,
        paymentData: { ...paymentData, id: paymentId },
        serverTimestamp: FieldValue.serverTimestamp(),
      });

      t.update(requestRef, {
        status: 'COMPLETED',
        processed_by: adminSession.email || adminSession.uid,
        processed_at: FieldValue.serverTimestamp(),
        pg_cancellation_id: pgCancellationId,
        pg_cancelled_at: pgCancelledAt,
      });

      if (Object.keys(companyUpdates).length > 0) t.update(companyRef, companyUpdates);
      if (uSnap?.exists && Object.keys(userUpdates).length > 0) t.update(uSnap.ref, userUpdates);

      if (pSnap.exists) {
        t.update(paymentRef, { refund_request_id: requestId, refunded_at: FieldValue.serverTimestamp(), is_refunded: true });
      }

      if (ppSnap.exists) {
        t.update(pendingPaymentRef, { refund_request_id: requestId, status: 'REFUNDED', refunded_at: FieldValue.serverTimestamp() });
      }

      if (activeReqData.credits_applied && activeReqData.credits_applied > 0) {
        const ledgerRef = companyRef.collection('CoinTransactions').doc();
        t.set(ledgerRef, {
          type: 'REFUND_PAID',
          amount: activeReqData.credits_applied,
          status: 'COMPLETED',
          description: '구독 환불 크레딧 복원',
          created_at: FieldValue.serverTimestamp(),
          ref: { type: 'SubscriptionRefundRequests', id: requestId },
        });
      }
    });
  } catch (err: any) {
    if (err.message?.includes('SUB_REFUND_STATE_MISMATCH')) {
      if (typeof (adminSession as any).email !== 'undefined' || typeof (adminSession as any).uid !== 'undefined') {
        await logAuditEvent('SUB_REFUND_STATE_MISMATCH', adminSession as AdminSession, {
          requestId, companyCode: activeReqData.company_code, pgCancellationId,
          detail: 'PG 환불은 완료되었으나 요청 상태 불일치로 DB 업데이트가 중단되었습니다.', reason: err.message,
        });
      }
      return { success: false, error: `REFUND_STATE_MISMATCH: ${err.message}`, status: 409 };
    }
    if (err.message?.startsWith('NOT_FOUND:')) return { success: false, error: err.message, status: 404 };
    return { success: false, error: 'Internal server error', status: 500 };
  }

  return { success: true, message: 'Refund approved.', status: 200, requestId };
}
