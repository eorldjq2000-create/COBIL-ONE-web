import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { AdminSession } from '@/lib/auth/verifyAdmin';
import { getPaymentInfoV2 } from '@/lib/portone';
import { SubscriptionRefundRequestItem, isEffectiveCanc } from './subscriptionRefundTypes';

export async function rejectSubscriptionRefund(
  adminSession: AdminSession | { email: string; uid: string },
  requestId: string,
  reason?: string
) {
  if (!reason || typeof reason !== 'string' || reason.trim().length === 0 || reason.trim().length > 200) {
    return { success: false, error: 'INVALID_REQUEST: reason is required and must be 1-200 characters.', status: 400 };
  }
  const requestRef = adminDb.collection('SubscriptionRefundRequests').doc(requestId);
  const snap = await requestRef.get();
  if (!snap.exists) return { success: false, error: 'NOT_FOUND: Refund request not found.', status: 404 };

  const reqData = snap.data() as SubscriptionRefundRequestItem;
  const seenStatus = reqData.status;
  const seenAttemptId = reqData.pg_attempt_id || null;
  if (seenStatus !== 'REQUESTED' && seenStatus !== 'PG_REQUESTED') {
    return { success: false, error: 'INVALID_STATE: Only REQUESTED or PG_REQUESTED status can be rejected.', status: 400 };
  }

  if (seenStatus === 'PG_REQUESTED') {
    const at = reqData.pg_attempt_at;
    const attemptTime = at?.toMillis ? at.toMillis() : (at instanceof Date ? at.getTime() : (at ? new Date(at).getTime() : 0));
    if (attemptTime > 0 && (Date.now() - attemptTime) <= 10 * 60 * 1000) {
      return { success: false, error: 'REFUND_IN_PROGRESS: Approval lease is active (within 10 minutes).', status: 409 };
    }
    const isCreditOnly = reqData.amount === 0 && (reqData.credits_applied || 0) > 0;
    if (!isCreditOnly) {
      let paymentInfo: any;
      try {
        paymentInfo = await getPaymentInfoV2(reqData.payment_id);
      } catch (err: any) {
        return { success: false, error: `PAYMENT_INFO_FAILED: ${err.message || 'Payment lookup failed'}`, status: 502 };
      }
      const hasCanc = Array.isArray(paymentInfo?.cancellations) && paymentInfo.cancellations.some((c: any) => isEffectiveCanc(c, requestId));
      if (hasCanc) return { success: false, error: 'ALREADY_CANCELLED_AT_PG: Payment is already cancelled at PG.', status: 409 };
    }
  }

  try {
    await adminDb.runTransaction(async (t) => {
      const rSnap = await t.get(requestRef);
      if (!rSnap.exists) throw new Error('NOT_FOUND: Record not found');
      const curReq = rSnap.data() as SubscriptionRefundRequestItem;
      const curStatus = curReq?.status;
      const curAttemptId = curReq?.pg_attempt_id || null;
      if (curStatus !== seenStatus || curAttemptId !== seenAttemptId) {
        throw new Error(`REFUND_STATE_CHANGED: Request status or lease changed (seen=${seenStatus}/${seenAttemptId}, cur=${curStatus}/${curAttemptId})`);
      }

      t.update(requestRef, {
        status: 'REJECTED',
        reject_reason: reason.trim(),
        rejected_at: FieldValue.serverTimestamp(),
        processed_by: adminSession.email || adminSession.uid,
        processed_at: FieldValue.serverTimestamp(),
      });
    });
  } catch (err: any) {
    if (err.message?.includes('REFUND_STATE_CHANGED')) return { success: false, error: err.message, status: 409 };
    if (err.message?.startsWith('NOT_FOUND:')) return { success: false, error: err.message, status: 404 };
    if (err.message?.startsWith('INVALID_STATE:')) return { success: false, error: err.message, status: 400 };
    return { success: false, error: 'Internal server error', status: 500 };
  }

  return { success: true, message: 'Refund rejected.', status: 200, requestId };
}
