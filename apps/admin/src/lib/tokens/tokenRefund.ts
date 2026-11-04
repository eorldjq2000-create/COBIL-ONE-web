import crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { AdminSession, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { currentAiTokenBalance } from '@/lib/aiTokenDefaults';
import { getPaymentInfoV2, cancelPaymentV2 } from '@/lib/portone';
import { readActiveLots } from './tokenLots';

export interface TokenRefundRequestItem {
  id: string; company_code: string; company_name?: string; lot_id: string; payment_id: string;
  paid_won: number; granted: number; tokens: number; rule: 'FULL_7D' | 'PARTIAL_90'; quote_won: number;
  status: 'REQUESTED' | 'PG_REQUESTED' | 'COMPLETED' | 'REJECTED' | 'CANCELLED';
  requested_by: string; requested_at: any; idempotency_key: string;
  processed_by?: string; processed_at?: any; reject_reason?: string; rejected_at?: any;
  pg_cancellation_id?: string; pg_cancelled_at?: any; pg_attempt_id?: string; pg_attempt_at?: any;
}

const isEffectiveCanc = (c: any, reqId: string) =>
  c?.reason?.includes(`TOKEN_REFUND:${reqId}`) && (c.status === 'SUCCEEDED' || c.status === 'REQUESTED');

export async function listTokenRefundRequests(): Promise<TokenRefundRequestItem[]> {
  const snap = await adminDb.collection('TokenRefundRequests').where('status', 'in', ['REQUESTED', 'PG_REQUESTED']).get();
  if (snap.empty) return [];
  const rawDocs = snap.docs.map((doc) => ({ id: doc.id, ...(doc.data() as any) }));
  const companyCodes = Array.from(new Set(rawDocs.map((d) => d.company_code).filter(Boolean)));
  const companyMap: Record<string, string> = {};
  await Promise.all(companyCodes.map(async (cc) => {
    try {
      const cSnap = await adminDb.collection('Companies').doc(cc).get();
      if (cSnap.exists) { const d = cSnap.data(); companyMap[cc] = d?.name || d?.company_name || d?.companyName || cc; }
    } catch { companyMap[cc] = cc; }
  }));
  return rawDocs.map((item) => ({ ...item, company_name: companyMap[item.company_code] || item.company_code }));
}

export async function approveTokenRefund(adminSession: AdminSession, requestId: string) {
  const requestRef = adminDb.collection('TokenRefundRequests').doc(requestId);
  const attemptId = crypto.randomUUID();
  let reqData: TokenRefundRequestItem | null = null, isAlreadyCompleted = false;

  try {
    await adminDb.runTransaction(async (t) => {
      const curSnap = await t.get(requestRef);
      if (!curSnap.exists) throw new Error('NOT_FOUND: Refund request not found.');
      const d = curSnap.data() as TokenRefundRequestItem;
      if (d.status === 'COMPLETED') { isAlreadyCompleted = true; reqData = d; return; }
      if (d.status !== 'REQUESTED' && d.status !== 'PG_REQUESTED') throw new Error(`REFUND_STATE_CHANGED: Request status is ${d.status}`);
      t.update(requestRef, {
        status: 'PG_REQUESTED', pg_attempt_id: attemptId, pg_attempt_at: FieldValue.serverTimestamp(),
        processed_by: adminSession.email || adminSession.uid, processed_at: FieldValue.serverTimestamp(),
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
  const activeReqData = reqData as TokenRefundRequestItem;

  let paymentInfo: any;
  try { paymentInfo = await getPaymentInfoV2(activeReqData.payment_id); } catch (err: any) {
    return { success: false, error: `PAYMENT_INFO_FAILED: ${err.message || 'Payment lookup failed'}`, status: 502 };
  }

  const existingCanc = Array.isArray(paymentInfo?.cancellations) ? paymentInfo.cancellations.find((c: any) => isEffectiveCanc(c, requestId)) : null;
  let pgCancellationId = existingCanc?.id || null, pgCancelledAt = existingCanc?.cancelledAt || null;

  if (!existingCanc) {
    const total = typeof paymentInfo?.amount?.total === 'number' ? paymentInfo.amount.total : 0;
    const cancelled = typeof paymentInfo?.amount?.cancelled === 'number' ? paymentInfo.amount.cancelled : 0;
    const cancellableAmount = paymentInfo?.cancellableAmount ?? paymentInfo?.amount?.cancellable ?? (total - cancelled);
    if (cancellableAmount < activeReqData.quote_won) return { success: false, error: 'CANCELLABLE_MISMATCH: Cancellable amount is less than quote_won', status: 502 };
    try {
      const cancelRes = await cancelPaymentV2(activeReqData.payment_id, `TOKEN_REFUND:${requestId}`, { amount: activeReqData.quote_won, currentCancellableAmount: cancellableAmount });
      pgCancellationId = cancelRes?.cancellation?.id || cancelRes?.id || 'pg_canc_done';
      pgCancelledAt = cancelRes?.cancellation?.cancelledAt || new Date().toISOString();
    } catch (err: any) { return { success: false, error: `PAYMENT_CANCEL_FAILED: ${err.message || 'PG cancel call failed'}`, status: 502 }; }
  }

  const companyRef = adminDb.collection('Companies').doc(activeReqData.company_code);
  const lotRef = companyRef.collection('TokenLots').doc(activeReqData.lot_id);

  try {
    await adminDb.runTransaction(async (t) => {
      const [rSnap, cSnap, lSnap] = await Promise.all([t.get(requestRef), t.get(companyRef), t.get(lotRef)]);
      if (!rSnap.exists || !cSnap.exists || !lSnap.exists) throw new Error('NOT_FOUND: Record missing');
      const rData = rSnap.data() as TokenRefundRequestItem, lData = lSnap.data() || {};
      const companyBalance = currentAiTokenBalance(cSnap.data());
      const isValid = rData.status === 'PG_REQUESTED' && rData.pg_attempt_id === attemptId && lData.status === 'REFUND_PENDING' && lData.refund_request_id === requestId;
      if (!isValid) throw new Error(`TOKEN_REFUND_STATE_MISMATCH: req_status=${rData.status}, req_attempt=${rData.pg_attempt_id}, expected_attempt=${attemptId}, lot_status=${lData.status}`);

      t.update(requestRef, {
        status: 'COMPLETED', processed_by: adminSession.email || adminSession.uid, processed_at: FieldValue.serverTimestamp(),
        pg_cancellation_id: pgCancellationId, pg_cancelled_at: pgCancelledAt,
      });
      t.update(lotRef, {
        status: 'REFUNDED', remaining: 0, refunded_tokens: activeReqData.tokens, refund_won: activeReqData.quote_won,
        refunded_at: FieldValue.serverTimestamp(), refund_request_id: requestId, updated_at: FieldValue.serverTimestamp(),
      });
      const ledgerRef = companyRef.collection('CoinTransactions').doc();
      t.set(ledgerRef, {
        type: 'REFUND_PAID', amount: 0, status: 'COMPLETED', description: `토큰 환불 승인 (${activeReqData.quote_won.toLocaleString()}원)`,
        allocations: [{ lot_id: activeReqData.lot_id, kind: lData.kind || 'PAID', amount: activeReqData.tokens }],
        balance_after: companyBalance, created_at: FieldValue.serverTimestamp(), ref: { type: 'TokenRefundRequests', id: requestId },
      });
    });
  } catch (err: any) {
    if (err.message?.includes('TOKEN_REFUND_STATE_MISMATCH')) {
      await logAuditEvent('TOKEN_REFUND_STATE_MISMATCH', adminSession, {
        requestId, companyCode: activeReqData.company_code, lotId: activeReqData.lot_id, pgCancellationId,
        detail: 'PG 환불은 완료되었으나 로트 상태가 REFUND_PENDING이 아니거나 요청 ID가 불일치하여 토큰 환불 확정이 중단되었습니다. 수동 확인이 필요합니다.', reason: err.message,
      });
      return { success: false, error: `REFUND_STATE_MISMATCH: ${err.message}`, status: 409 };
    }
    if (err.message?.startsWith('NOT_FOUND:')) return { success: false, error: err.message, status: 404 };
    return { success: false, error: 'Internal server error', status: 500 };
  }

  await logAuditEvent('TOKEN_REFUND_APPROVE', adminSession, { requestId, companyCode: activeReqData.company_code, lotId: activeReqData.lot_id, quoteWon: activeReqData.quote_won, pgCancellationId });
  return { success: true, message: 'Refund approved.', status: 200, requestId };
}

export async function rejectTokenRefund(adminSession: AdminSession, requestId: string, reason?: string) {
  if (!reason || typeof reason !== 'string' || reason.trim().length === 0 || reason.trim().length > 200) {
    return { success: false, error: 'INVALID_REQUEST: reason is required and must be 1-200 characters.', status: 400 };
  }
  const requestRef = adminDb.collection('TokenRefundRequests').doc(requestId);
  const snap = await requestRef.get();
  if (!snap.exists) return { success: false, error: 'NOT_FOUND: Refund request not found.', status: 404 };

  const reqData = snap.data() as TokenRefundRequestItem;
  const seenStatus = reqData.status, seenAttemptId = reqData.pg_attempt_id || null;
  if (seenStatus !== 'REQUESTED' && seenStatus !== 'PG_REQUESTED') {
    return { success: false, error: 'INVALID_STATE: Only REQUESTED or PG_REQUESTED status can be rejected.', status: 400 };
  }

  if (seenStatus === 'PG_REQUESTED') {
    const at = reqData.pg_attempt_at;
    const attemptTime = at?.toMillis ? at.toMillis() : (at instanceof Date ? at.getTime() : (at ? new Date(at).getTime() : 0));
    if (attemptTime > 0 && (Date.now() - attemptTime) <= 10 * 60 * 1000) {
      return { success: false, error: 'REFUND_IN_PROGRESS: Approval lease is active (within 10 minutes).', status: 409 };
    }
    let paymentInfo: any;
    try { paymentInfo = await getPaymentInfoV2(reqData.payment_id); } catch (err: any) {
      return { success: false, error: `PAYMENT_INFO_FAILED: ${err.message || 'Payment lookup failed'}`, status: 502 };
    }
    const hasCanc = Array.isArray(paymentInfo?.cancellations) && paymentInfo.cancellations.some((c: any) => isEffectiveCanc(c, requestId));
    if (hasCanc) return { success: false, error: 'ALREADY_CANCELLED_AT_PG: Payment is already cancelled at PG.', status: 409 };
  }

  const companyRef = adminDb.collection('Companies').doc(reqData.company_code);
  const lotRef = companyRef.collection('TokenLots').doc(reqData.lot_id);

  try {
    await adminDb.runTransaction(async (t) => {
      const [rSnap, cSnap, lSnap, activeLots] = await Promise.all([t.get(requestRef), t.get(companyRef), t.get(lotRef), readActiveLots(t, companyRef)]);
      if (!rSnap.exists || !cSnap.exists || !lSnap.exists) throw new Error('NOT_FOUND: Record not found');
      const curReq = rSnap.data() as TokenRefundRequestItem;
      const curStatus = curReq?.status, curAttemptId = curReq?.pg_attempt_id || null;
      if (curStatus !== seenStatus || curAttemptId !== seenAttemptId) {
        throw new Error(`REFUND_STATE_CHANGED: Request status or lease changed (seen=${seenStatus}/${seenAttemptId}, cur=${curStatus}/${curAttemptId})`);
      }

      const lotData = lSnap.data() || {}, companyData = cSnap.data() || {};
      const companyBalance = currentAiTokenBalance(companyData), isMigrated = Boolean(companyData.token_lots_migrated_at);
      const tokensToRestore = reqData.tokens;
      const activeSum = activeLots.filter((l) => l.id !== reqData.lot_id).reduce((s, l) => s + (l.remaining || 0), 0);
      const balanceAfter = isMigrated ? activeSum + tokensToRestore : companyBalance + tokensToRestore;

      t.update(requestRef, {
        status: 'REJECTED', reject_reason: reason.trim(), rejected_at: FieldValue.serverTimestamp(),
        processed_by: adminSession.email || adminSession.uid, processed_at: FieldValue.serverTimestamp(),
      });
      t.update(lotRef, { status: 'ACTIVE', remaining: tokensToRestore, refund_request_id: null, updated_at: FieldValue.serverTimestamp() });
      t.update(companyRef, { ai_token_balance: balanceAfter });

      const ledgerRef = companyRef.collection('CoinTransactions').doc();
      t.set(ledgerRef, {
        type: 'REFUND_CANCEL', amount: tokensToRestore, status: 'COMPLETED', description: `환불 반려 (${reason.trim()})`,
        allocations: [{ lot_id: reqData.lot_id, kind: lotData.kind || 'PAID', amount: tokensToRestore }],
        balance_after: balanceAfter, created_at: FieldValue.serverTimestamp(), ref: { type: 'TokenRefundRequests', id: requestId },
      });
    });
  } catch (err: any) {
    if (err.message?.includes('REFUND_STATE_CHANGED')) return { success: false, error: err.message, status: 409 };
    if (err.message?.startsWith('NOT_FOUND:')) return { success: false, error: err.message, status: 404 };
    if (err.message?.startsWith('INVALID_STATE:')) return { success: false, error: err.message, status: 400 };
    return { success: false, error: 'Internal server error', status: 500 };
  }

  await logAuditEvent('TOKEN_REFUND_REJECT', adminSession, { requestId, companyCode: reqData.company_code, lotId: reqData.lot_id, reason: reason.trim() });
  return { success: true, message: 'Refund rejected.', status: 200, requestId };
}
