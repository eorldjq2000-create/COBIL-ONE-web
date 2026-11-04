import { adminDb } from '@/lib/firebase-admin';
import { logAuditEvent, SYSTEM_ACTOR } from '@/lib/auth/verifyAdmin';

export interface PendingCheckResult {
  ok: boolean;
  pendingType?: string;
  error?: string;
  status?: number;
}

export async function verifyPendingPayment(
  paymentId: string,
  amount: number,
  customerUid?: string
): Promise<PendingCheckResult> {
  const pendingDoc = await adminDb.collection('PendingPayments').doc(paymentId).get();

  if (pendingDoc.exists) {
    const data = pendingDoc.data() || {};
    const expectedAmount = data.amount;
    const pendingType = data.type;

    if (typeof expectedAmount === 'number' && expectedAmount !== amount) {
      console.error(`[SECURITY_ALERT] Webhook amount mismatch for ${paymentId}: expected ${expectedAmount}, got ${amount}`);
      await logAuditEvent('PORTONE_WEBHOOK_AMOUNT_MISMATCH', SYSTEM_ACTOR, {
        paymentId,
        expectedAmount,
        actualAmount: amount,
        customerUid: customerUid || null,
        timestamp: new Date(),
        status: 'REJECTED',
      });
      return {
        ok: false,
        status: 400,
        error: `Amount mismatch: expected ${expectedAmount}, got ${amount}`,
      };
    }

    return { ok: true, pendingType };
  }

  // 정기 자동 갱신 등 대조 대상이 없는 경우: 거부하지 않고 통과하되 감사 기록에 남김
  const logged = await logAuditEvent('PORTONE_WEBHOOK_NO_PENDING_ORDER', SYSTEM_ACTOR, {
    paymentId,
    amount,
    customerUid: customerUid || null,
    note: 'No PendingPayments document found (likely recurring auto-renewal). Amount comparison skipped.',
    timestamp: new Date(),
    status: 'SKIPPED_VERIFICATION',
  });

  if (!logged) {
    return { ok: false, status: 500, error: 'Audit log failed' };
  }

  return { ok: true, pendingType: undefined };
}
